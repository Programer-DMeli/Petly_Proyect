import json
from datetime import timedelta
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import DEFAULT, patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from apps.acceso.eventos_avisos import FlujoAvisos, mensaje
from apps.acceso.models import CanalAvisos, CriteriosAviso, SolicitudEvento
from apps.albergues.models import Albergue, EventoAdopcion

class EventosTest(TestCase):
    def setUp(self):
        User=get_user_model()
        self.owner=User.objects.create_user(username='event-owner',rol='ALBERGUE')
        self.other=User.objects.create_user(username='event-other',rol='ALBERGUE')
        Albergue.objects.create(usuario=self.owner,nombre='Hogar',direccion='Lima')
        Albergue.objects.create(usuario=self.other,nombre='Otro',direccion='Lima')
        self.client=APIClient();self.client.force_authenticate(self.owner)
        now=timezone.now()+timedelta(days=1)
        self.payload=dict(titulo='Jornada',descripcion='Adopción presencial',inicio=now.isoformat(),fin=(now+timedelta(hours=2)).isoformat(),ubicacion='Lima',contacto_publico='contacto@example.test')

    def test_crear_editar_cancelar_y_consulta_publica(self):
        response=self.client.post('/api/eventos/',self.payload,format='json');self.assertEqual(response.status_code,201)
        url=f'/api/eventos/{response.data["id"]}/'
        self.assertEqual(self.client.patch(url,{'titulo':'Jornada actualizada'},format='json').status_code,200)
        self.assertEqual(self.client.patch(url,{'cancelado':True},format='json').status_code,200)
        self.client.force_authenticate(None)
        response=self.client.get(url);self.assertEqual(response.status_code,200);self.assertTrue(response.data['cancelado'])
        self.assertEqual(EventoAdopcion.objects.count(),1)

    def test_otro_albergue_no_modifica_y_anonimo_no_crea(self):
        response=self.client.post('/api/eventos/',self.payload,format='json')
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.patch(f'/api/eventos/{response.data["id"]}/',{'titulo':'Ajeno'},format='json').status_code,404)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post('/api/eventos/',self.payload,format='json').status_code,403)

    def test_rechaza_campos_vacios_y_fechas_invalidas(self):
        self.assertEqual(self.client.post('/api/eventos/',{**self.payload,'ubicacion':''},format='json').status_code,400)
        self.assertEqual(self.client.post('/api/eventos/',{**self.payload,'fin':self.payload['inicio']},format='json').status_code,400)

    def test_evento_y_publicacion_comparten_png_hasta_un_cambio_de_lugar(self):
        creado = self.client.post("/api/eventos/", self.payload, format="json").data
        evento_url = f"/api/eventos/{creado['id']}/"
        pedido_id = creado["afiche"]["pedido_id"]
        self.assertEqual(creado["afiche"]["estado"], "PENDIENTE")
        trabajador = APIClient()
        headers = {"HTTP_X_AFICHE_WORKER_TOKEN": "solo-eventos-prueba"}
        with TemporaryDirectory() as carpeta, override_settings(AFICHE_WORKER_TOKEN="solo-eventos-prueba", PRIVATE_FILES_ROOT=carpeta):
            pedido = trabajador.post("/api/mascotas/interno/afiches/tomar/", **headers).data
            self.assertEqual(pedido["id"], pedido_id)
            self.assertEqual(pedido["datos_afiche"]["evento"]["ubicacion"], self.payload["ubicacion"])
            png = BytesIO()
            Image.new("RGB", (1080, 1350), "white").save(png, "PNG")
            entrega = trabajador.post(f"/api/mascotas/interno/afiches/{pedido_id}/entregar/", {
                "reserva": pedido["reserva"], "estado": "COMPLETADO",
                "fondo": SimpleUploadedFile("evento.png", png.getvalue(), content_type="image/png"),
                "texto_publicacion": json.dumps({
                    "titulo": "Jornada", "texto_redes": "Te esperamos en Lima.", "llamada_accion": "Ven a la jornada",
                }),
            }, format="multipart", **headers)
            self.assertEqual(entrega.status_code, 200)
            publico = APIClient().get(evento_url).data["afiche"]["png_url"]
            self.assertEqual(b"".join(APIClient().get(publico).streaming_content), png.getvalue())
            self.assertEqual(b"".join(self.client.get(entrega.data["png_url"]).streaming_content), png.getvalue())
            cambio = self.client.patch(evento_url, {"ubicacion": "Miraflores"}, format="json").data
            self.assertTrue(cambio["afiche"]["desactualizado"])
            self.assertIsNone(APIClient().get(evento_url).data["afiche"])
            self.assertEqual(APIClient().get(publico).status_code, 404)

    def test_publicar_notifica_en_vivo_a_cada_adoptante_activo(self):
        user = get_user_model()
        adoptante = user.objects.create_user(username="event-adopter", rol="ADOPTANTE")
        otro_adoptante = user.objects.create_user(username="event-adopter-2", rol="ADOPTANTE")
        inactivo = user.objects.create_user(username="event-inactive", rol="ADOPTANTE", is_active=False)
        # La preferencia de mascotas no afecta la agenda de eventos.
        CriteriosAviso.objects.create(adoptante=adoptante, activo=False)
        flujo = FlujoAvisos(adoptante.pk, (timezone.now() + timedelta(minutes=1)).timestamp())
        self.assertEqual(flujo.trama(flujo.canal.first()), mensaje("sincronizar"))
        bandeja = "/api/acceso/notificaciones/"

        response = self.client.post("/api/eventos/", self.payload, format="json")
        self.assertEqual(response.status_code, 201)
        evento_id = response.data["id"]
        self.assertEqual(flujo.trama(flujo.canal.first()), mensaje("avisos", {"solicitudes": []}))
        self.assertCountEqual(
            SolicitudEvento.objects.filter(evento_adopcion_id=evento_id).values_list("destinatario_id", flat=True),
            [adoptante.pk, otro_adoptante.pk],
        )
        self.client.force_authenticate(adoptante)
        response = self.client.get(bandeja)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["no_leidas"], 1)
        aviso, = response.data["results"]
        self.assertEqual(aviso["evento_adopcion_id"], evento_id)
        self.assertEqual(aviso["tipo"], "NUEVO_EVENTO_ADOPCION")
        self.assertEqual(aviso["mensaje"], self.payload["titulo"])
        self.assertEqual(aviso["albergue_nombre"], "Hogar")
        self.assertIsNone(aviso["mascota_id"])
        self.assertEqual(self.client.get(f"/api/eventos/{evento_id}/").status_code, 200)

        leer_url = f"{bandeja}{aviso['id']}/leer/"
        for usuario in (otro_adoptante, inactivo, self.owner):
            self.client.force_authenticate(usuario)
            self.assertEqual(self.client.post(leer_url).status_code, 404)
        self.client.force_authenticate(adoptante)
        self.assertIsNotNone(self.client.post(leer_url).data["leido_en"])
        self.assertEqual(self.client.get(f"{bandeja}no-leidas/").data["no_leidas"], 0)

        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.patch(f"/api/eventos/{evento_id}/", {"titulo": "Editado"}, format="json").status_code, 200)
        self.assertEqual(self.client.patch(f"/api/eventos/{evento_id}/", {"cancelado": True}, format="json").status_code, 200)
        self.assertEqual(SolicitudEvento.objects.filter(evento_adopcion_id=evento_id).count(), 2)
        self.assertEqual(CanalAvisos.objects.get(adoptante=adoptante).revision, 1)
        self.client.force_authenticate(otro_adoptante)
        self.assertEqual(self.client.get(f"{bandeja}no-leidas/").data["no_leidas"], 1)
        self.assertEqual(self.client.post(f"{bandeja}leer-todas/").data["actualizadas"], 1)

    def test_si_falla_un_aviso_se_revierte_la_publicacion(self):
        user = get_user_model()
        user.objects.create_user(username="event-adopter", rol="ADOPTANTE")
        user.objects.create_user(username="event-adopter-2", rol="ADOPTANTE")
        crear_original = SolicitudEvento.objects.create

        with patch.object(SolicitudEvento.objects, "create", side_effect=[
            DEFAULT, RuntimeError("Error al guardar el segundo aviso"),
        ], wraps=crear_original):
            with self.assertRaisesMessage(RuntimeError, "Error al guardar el segundo aviso"):
                self.client.post("/api/eventos/", self.payload, format="json")

        self.assertFalse(EventoAdopcion.objects.exists())
        self.assertFalse(SolicitudEvento.objects.exists())
        self.assertFalse(CanalAvisos.objects.exists())

    def test_historial_publico_incluye_eventos_pasados_de_albergues_activos(self):
        inicio = timezone.now() - timedelta(days=2)
        datos = {**self.payload, 'inicio': inicio, 'fin': inicio + timedelta(hours=2)}
        anterior = EventoAdopcion.objects.create(albergue=Albergue.objects.get(usuario=self.owner), **datos)
        inactivo = Albergue.objects.get(usuario=self.other)
        inactivo.activo = False
        inactivo.save(update_fields=['activo'])
        EventoAdopcion.objects.create(albergue=inactivo, **datos)
        self.client.force_authenticate(None)

        def ids(url):
            respuesta = self.client.get(url)
            self.assertEqual(respuesta.status_code, 200)
            datos_lista = respuesta.data
            return [evento['id'] for evento in (
                datos_lista['results'] if isinstance(datos_lista, dict) else datos_lista
            )]

        self.assertEqual(ids('/api/eventos/'), [])
        self.assertEqual(ids('/api/eventos/?historial=1'), [anterior.id])
