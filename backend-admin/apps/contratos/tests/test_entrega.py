from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.acceso.models import Postulante, SolicitudAdopcion
from apps.albergues.models import Albergue
from apps.contratos.models import ContratoAdopcion
from apps.mascotas.models import Mascota


class ConfirmarEntregaApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user(
            username="albergue-entrega", password="test-pass", rol="ALBERGUE"
        )
        self.albergue = Albergue.objects.create(
            usuario=self.owner, nombre="Refugio de prueba", direccion="Lima"
        )
        self.mascota = Mascota.objects.create(
            albergue=self.albergue, nombre="Luna", codigo="ENTREGA01",
            especie=Mascota.Especie.PERRO, sexo=Mascota.Sexo.HEMBRA,
            estado=Mascota.Estado.EN_PROCESO,
        )
        postulante = Postulante.objects.create(
            documento_numero="87654321", nombres="Ana", apellidos="Prueba"
        )
        self.solicitud = SolicitudAdopcion.objects.create(
            postulante=postulante, mascota=self.mascota, albergue=self.albergue,
            estado=SolicitudAdopcion.Estado.APROBADA,
            estado_revision_veterinaria=SolicitudAdopcion.RevisionVeterinaria.APTA,
            fecha_recojo_programado=timezone.now() + timezone.timedelta(days=1),
        )
        self.client = APIClient()
        self.client.force_authenticate(self.owner)
        self.url = f"/api/contratos/solicitudes/{self.solicitud.pk}/entrega/"
        self.payload = {
            "confirma_entrega": True,
            "satisfaccion_entrega": 5,
            "entrega_observaciones": "Entrega realizada.",
        }

    def test_endpoint_correcto_rechaza_si_no_hay_contrato(self):
        response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.data["detail"], "Contrato no encontrado.")

    def test_endpoint_correcto_rechaza_contrato_sin_firmas_o_documento(self):
        ContratoAdopcion.objects.create(
            solicitud=self.solicitud,
            contenido_html="<p>Contrato</p>",
            contenido_sha256="a" * 64,
        )
        response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(response.status_code, 409)
        self.assertIn("documento final", response.data["detail"])

    def test_endpoint_correcto_confirma_entrega_con_contrato_firmado(self):
        ContratoAdopcion.objects.create(
            solicitud=self.solicitud,
            estado=ContratoAdopcion.Estado.FIRMADO,
            contenido_html="<p>Contrato</p>",
            contenido_sha256="a" * 64,
            documento_firmado="contratos/firmados/prueba.pdf",
        )
        response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["estado"], SolicitudAdopcion.Estado.ENTREGADA)
        self.solicitud.refresh_from_db()
        self.mascota.refresh_from_db()
        self.assertEqual(self.solicitud.entrega_satisfaccion, 5)
        self.assertEqual(self.mascota.estado, Mascota.Estado.ADOPTADO)
