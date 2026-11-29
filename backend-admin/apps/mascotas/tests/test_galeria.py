from datetime import timedelta
from io import BytesIO
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from apps.albergues.models import Albergue, EventoAdopcion
from apps.mascotas.afiches import almacenamiento_afiches, ficha_evento
from apps.mascotas.models import ImagenGaleria, Mascota, PedidoAfiche


class GaleriaTest(TestCase):
    def setUp(self):
        media = TemporaryDirectory()
        self.addCleanup(media.cleanup)
        config = self.settings(PRIVATE_FILES_ROOT=media.name, MEDIA_ROOT=media.name)
        config.enable()
        self.addCleanup(config.disable)
        user = get_user_model()
        self.usuario = user.objects.create_user(username="galeria-refugio", rol="ALBERGUE")
        self.otro = user.objects.create_user(username="otro-refugio", rol="ALBERGUE")
        self.albergue = Albergue.objects.create(usuario=self.usuario, nombre="Refugio", telefono="+51 999 999 999")
        Albergue.objects.create(usuario=self.otro, nombre="Otro refugio")
        self.api = APIClient()
        self.api.force_authenticate(self.usuario)
        self.ajeno = APIClient()
        self.ajeno.force_authenticate(self.otro)
        self.mascota = Mascota.objects.create(
            albergue=self.albergue, nombre="Luna", codigo="GAL-01", especie="PERRO", sexo="HEMBRA",
        )
        self.lista = reverse("galeria-listar")

    def crear_pedido(self, titulo="Conoce a Luna", color="white", **campos):
        contenido = BytesIO()
        Image.new("RGB", (1080, 1350), color).save(contenido, "PNG")
        datos = {
            "mascota": self.mascota,
            "datos_afiche": {"mascota": {"nombre": self.mascota.nombre}},
            "tipo": PedidoAfiche.Tipo.MASCOTA,
            "estado": PedidoAfiche.Estado.COMPLETADO,
            "completado_en": timezone.now(),
            "publicacion": True,
        }
        pedido = PedidoAfiche.objects.create(
            albergue=self.albergue, texto_publicacion={"titulo": titulo}, **{**datos, **campos},
        )
        pedido.ruta_resultado = almacenamiento_afiches().save(
            f"afiches/{pedido.pk}/final.png", ContentFile(contenido.getvalue()),
        )
        pedido.save(update_fields=["ruta_resultado"])
        return pedido, contenido.getvalue()

    def guardar(self, pedido):
        return self.api.post(reverse("galeria-guardar", args=[pedido.pk]))

    def test_propiedad_deduplicacion_descarga_y_quitar_solo_la_coleccion(self):
        pedido, png = self.crear_pedido()
        self.assertEqual(self.ajeno.post(reverse("galeria-guardar", args=[pedido.pk])).status_code, 404)
        primera = self.guardar(pedido)
        self.assertEqual(primera.status_code, 201)
        imagen = primera.data
        repetida = self.guardar(pedido)
        self.assertEqual(repetida.status_code, 200)
        self.assertEqual(repetida.data, imagen)
        self.assertEqual(self.api.get(self.lista).data["count"], 1)
        self.assertEqual(self.ajeno.get(self.lista).data["count"], 0)
        self.assertEqual(self.ajeno.get(imagen["png_url"]).status_code, 404)
        quitar = reverse("galeria-quitar", args=[imagen["id"]])
        self.assertEqual(self.ajeno.delete(quitar).status_code, 404)
        self.assertEqual(b"".join(self.api.get(imagen["png_url"]).streaming_content), png)
        consulta = reverse("afiche-consultar", args=[pedido.pk])
        self.assertEqual(self.api.get(consulta).data["galeria_id"], imagen["id"])
        self.assertEqual(self.api.delete(quitar).status_code, 204)
        self.assertEqual(self.api.get(self.lista).data["count"], 0)
        self.assertEqual(self.api.get(imagen["png_url"]).status_code, 404)
        self.assertIsNone(self.api.get(consulta).data["galeria_id"])
        self.assertEqual(b"".join(self.api.get(reverse("afiche-png", args=[pedido.pk])).streaming_content), png)

    def test_cada_version_conserva_el_png_al_eliminar_el_origen(self):
        original, png = self.crear_pedido()
        guardada = self.guardar(original).data
        archivo = BytesIO()
        Image.new("RGB", (32, 40), "green").save(archivo, "PNG")
        self.mascota.foto_principal.save("luna.png", ContentFile(archivo.getvalue()))
        regenerada = self.api.post(reverse("afiche-regenerar", args=[original.pk]))
        self.assertEqual(regenerada.status_code, 201)
        self.assertNotEqual(regenerada.data["id"], original.pk)
        self.assertEqual(b"".join(self.api.get(guardada["png_url"]).streaming_content), png)
        siguiente = PedidoAfiche.objects.get(pk=regenerada.data["id"])
        siguiente.ruta_resultado = almacenamiento_afiches().save(
            f"afiches/{siguiente.pk}/final.png", ContentFile(png),
        )
        siguiente.estado = PedidoAfiche.Estado.COMPLETADO
        siguiente.completado_en = timezone.now()
        siguiente.save(update_fields=["ruta_resultado", "estado", "completado_en"])
        reciente = self.guardar(siguiente).data
        self.assertNotEqual(guardada["id"], reciente["id"])
        self.mascota.delete()
        resultados = self.api.get(self.lista).data["results"]
        self.assertEqual([item["id"] for item in resultados], [reciente["id"], guardada["id"]])
        self.assertTrue(all(item["pedido_id"] is None for item in resultados))
        self.assertEqual(b"".join(self.api.get(guardada["png_url"]).streaming_content), png)

    def test_busqueda_categorias_paginacion_y_evento_desactualizado(self):
        inicio = timezone.now() + timedelta(days=1)
        evento = EventoAdopcion.objects.create(
            albergue=self.albergue, titulo="Jornada de Surco", descripcion="Evento",
            inicio=inicio, fin=inicio + timedelta(hours=1), ubicacion="Surco", contacto_publico="900000001",
        )
        adopcion, _ = self.crear_pedido("Una familia")
        self.guardar(adopcion)
        jornada, _ = self.crear_pedido(
            "Nos vemos el domingo", mascota=None, evento=evento, tipo=PedidoAfiche.Tipo.EVENTO,
            datos_afiche={"evento": ficha_evento(evento)},
        )
        guardada = self.guardar(jornada).data
        for categoria in ("EDUCATIVA", "MOTIVADORA"):
            campana, _ = self.crear_pedido(
                f"Post {categoria}", mascota=None, tipo=PedidoAfiche.Tipo.CAMPANA,
                datos_afiche={"campana": {"categoria": categoria}},
            )
            self.guardar(campana)
        self.assertEqual(self.api.get(self.lista, {"q": "luna"}).data["count"], 1)
        self.assertEqual(self.api.get(self.lista, {"q": "Una familia"}).data["count"], 1)
        self.assertEqual(self.api.get(self.lista, {"q": "Surco", "categoria": "EVENTOS"}).data["count"], 1)
        self.assertEqual(self.api.get(self.lista, {"q": "Surco", "categoria": "EDUCACION"}).data["count"], 0)
        self.assertEqual(self.api.get(self.lista, {"categoria": "EDUCACION"}).data["count"], 1)
        self.assertEqual(self.api.get(self.lista, {"categoria": "MOTIVACION"}).data["count"], 1)
        for _ in range(18):
            extra = self.crear_pedido()[0]
            self.guardar(extra)
        self.assertTrue(self.api.get(self.lista).data["next"])
        self.assertEqual(len(self.api.get(self.lista, {"page": 2}).data["results"]), 2)
        evento.ubicacion = "Barranco"
        evento.save(update_fields=["ubicacion"])
        jornada.delete()
        item, = self.api.get(self.lista, {"imagen": guardada["id"]}).data["results"]
        self.assertTrue(item["desactualizada"])
        self.assertIsNone(item["pedido_id"])

    def test_requiere_png_final_disponible(self):
        for kwargs, esperado in (
            ({"publicacion": False}, 404),
            ({"estado": PedidoAfiche.Estado.PENDIENTE}, 400),
            ({}, 404),
        ):
            pedido, _ = self.crear_pedido(**kwargs)
            if not kwargs:
                almacenamiento_afiches().delete(pedido.ruta_resultado)
            self.assertEqual(self.guardar(pedido).status_code, esperado)
        self.assertFalse(ImagenGaleria.objects.exists())
