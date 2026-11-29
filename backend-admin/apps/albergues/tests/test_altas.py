from django.db import connection
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.acceso.models import AdoptanteProfile, EventoAuditoria, SolicitudAdopcion, User
from apps.albergues.models import Albergue, SolicitudAltaAlbergue
from apps.mascotas.models import Mascota


@override_settings(
    INTERNAL_API_SECRET="secreto-interno-de-pruebas-solo",
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
)
class AltasAlbergueTest(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(username="admin-alta", rol="ADMIN", usuario_spring_id=10)
        cls.adoptante = User.objects.create_user(
            username="adoptante-alta", email="adoptante@example.test", usuario_spring_id=20,
        )
        cls.otro = User.objects.create_user(username="otro-alta", usuario_spring_id=21)
        cls.datos = {"nombre": "Refugio de prueba", "direccion": "Lima"}
        # Flyway es propietario de la tabla usuarios. El entorno SQLite de Django
        # no ejecuta las migraciones de Spring.
        with connection.cursor() as cursor:
            cursor.execute(
                "CREATE TABLE usuarios (id BIGINT PRIMARY KEY, rol VARCHAR(20), token_version INT, "
                "cuenta_eliminada BOOLEAN, updated_at DATETIME)"
            )
            cursor.execute("INSERT INTO usuarios VALUES (20, 'ADOPTANTE', 7, FALSE, CURRENT_TIMESTAMP)")

    def enviar(self):
        self.client.force_authenticate(self.adoptante)
        return self.client.post(reverse("mi-alta-albergue"), {
            **self.datos, "estado": "APROBADA", "activo": False, "rol": "ADMIN", "propietario_spring_id": 21,
        }, format="json")

    def decidir(self, solicitud, estado, motivo=""):
        return self.client.patch(
            reverse("revisar-alta-albergue", args=[solicitud["id"]]),
            {"estado": estado, "motivo": motivo, "actualizado_en": solicitud["actualizado_en"]}, format="json",
        )

    def test_aprueba_en_la_misma_identidad_y_conserva_su_historial(self):
        refugio = Albergue.objects.create(usuario=self.otro, nombre="Refugio anterior", direccion="Lima")
        mascota = Mascota.objects.create(albergue=refugio, nombre="Luna", codigo="ALTA-LUNA", especie="GATO")
        historial = SolicitudAdopcion.objects.create(adoptante=self.adoptante, mascota=mascota, albergue=refugio)
        perfil = AdoptanteProfile.objects.create(user=self.adoptante)
        respuesta = self.enviar()
        self.assertEqual(respuesta.status_code, 201)
        solicitud = respuesta.data
        self.assertEqual(solicitud["estado"], "PENDIENTE")
        self.assertEqual(dict(solicitud["datos"]), self.datos)
        self.assertEqual(self.enviar().status_code, 409)
        self.assertEqual(self.client.get(reverse("altas-albergues-admin")).status_code, 403)
        self.assertEqual(self.decidir(solicitud, "APROBADA").status_code, 403)
        self.assertEqual(self.client.post(reverse("albergue-list"), self.datos, format="json").status_code, 403)
        self.client.force_authenticate(None)
        autoalta = self.client.put(reverse("sincronizar_rol_interno"), {
            "usuario_spring_id": 20, "correo": self.adoptante.email, "rol": "ALBERGUE",
        }, HTTP_X_INTERNAL_SECRET="secreto-interno-de-pruebas-solo", format="json")
        self.assertEqual(autoalta.status_code, 409)
        self.client.force_authenticate(self.admin)
        aprobada = self.decidir(solicitud, "APROBADA")
        self.assertEqual(aprobada.status_code, 200, aprobada.data)
        repetida = self.decidir(solicitud, "APROBADA")
        self.assertEqual(repetida.data["albergue_id"], aprobada.data["albergue_id"])
        self.assertEqual(Albergue.objects.filter(usuario=self.adoptante).count(), 1)
        self.assertEqual(EventoAuditoria.objects.filter(accion="ALTA_ALBERGUE_APROBADA").count(), 1)
        self.adoptante.refresh_from_db()
        historial.refresh_from_db()
        perfil.refresh_from_db()
        self.assertEqual(historial.adoptante_id, self.adoptante.pk)
        self.assertEqual(perfil.user_id, self.adoptante.pk)
        self.assertEqual(self.adoptante.rol, "ALBERGUE")
        with connection.cursor() as cursor:
            cursor.execute("SELECT rol, token_version FROM usuarios WHERE id = 20")
            self.assertEqual(cursor.fetchone(), ("ALBERGUE", 8))

    def test_rechazo_visible_y_resolicitud_invalida_la_revision_anterior(self):
        solicitud = self.enviar().data
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.decidir(solicitud, "RECHAZADA", " ").status_code, 400)
        self.assertEqual(self.decidir(solicitud, "RECHAZADA", "Falta dirección verificable").status_code, 200)
        self.client.force_authenticate(self.otro)
        self.assertIsNone(self.client.get(reverse("mi-alta-albergue")).data["solicitud"])
        self.client.force_authenticate(self.adoptante)
        rechazada = self.client.get(reverse("mi-alta-albergue")).data["solicitud"]
        self.assertEqual(rechazada["motivo"], "Falta dirección verificable")
        self.adoptante.refresh_from_db()
        self.assertEqual(self.adoptante.rol, "ADOPTANTE")
        nueva = self.enviar()
        self.assertEqual(nueva.status_code, 200)
        self.assertEqual(nueva.data["id"], solicitud["id"])
        self.assertEqual(SolicitudAltaAlbergue.objects.count(), 1)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.decidir(solicitud, "APROBADA").status_code, 409)

    def test_registro_ignora_roles_enviados_por_el_cliente(self):
        for rol in ("ADMIN", "ALBERGUE"):
            correo = rol.lower() + "@example.test"
            respuesta = self.client.post(reverse("auth_registro"), {
                "username": "registro-" + rol.lower(), "email": correo, "rol": rol,
                "password": "Asp3n-bosque-agua-13", "password_confirm": "Asp3n-bosque-agua-13",
            }, format="json")
            self.assertEqual(respuesta.status_code, 201, respuesta.data)
            self.assertEqual(User.objects.get(email=correo).rol, "ADOPTANTE")
