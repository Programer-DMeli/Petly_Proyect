from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.exceptions import Throttled
from rest_framework.test import APIClient, APIRequestFactory, force_authenticate

from apps.acceso.models import SolicitudAdopcion, VerificacionKyc
from apps.albergues.models import Albergue
from apps.contratos.firmas_codigo import emitir_codigo, confirmar_firma, _cifrador
from apps.contratos.models import CodigoFirmaContrato, ConsentimientoFirmaContrato, ContratoAdopcion
from apps.contratos.services import crear_borrador, sincronizar_version_codigo
from apps.contratos.views import GenerarContratoView
from apps.mascotas.models import Mascota


@override_settings(
    ADOPTION_CONTRACT_TERMS="Términos de prueba aislados.",
    ADOPTION_CONTRACT_TERMS_VERSION="test-1",
    ADOPTION_CONTRACT_TERMS_APPROVED_BY="Equipo de prueba",
    ADOPTION_CONTRACT_TERMS_APPROVED=True,
)
class FirmaCodigoTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.owner = User.objects.create_user("firma-owner", email="owner@example.test", password="pw", rol="ALBERGUE")
        self.other_owner = User.objects.create_user("firma-owner-2", email="owner2@example.test", password="pw", rol="ALBERGUE")
        self.adopter = User.objects.create_user("firma-adopter", email="adopter@example.test", password="pw", rol="ADOPTANTE")
        self.other_adopter = User.objects.create_user("firma-adopter-2", email="adopter2@example.test", password="pw", rol="ADOPTANTE")
        self.admin = User.objects.create_user("firma-admin", email="admin@example.test", password="pw", rol="ADMIN", is_staff=True)
        VerificacionKyc.objects.create(adoptante=self.adopter, dni="12345678", nombres="Ana", apellidos="Prueba", estado="VERIFICADO")
        self.albergue = Albergue.objects.create(usuario=self.owner, nombre="Albergue de prueba", direccion="Lima")
        self.otra_albergue = Albergue.objects.create(usuario=self.other_owner, nombre="Otro albergue", direccion="Cusco")
        self.mascota = Mascota.objects.create(albergue=self.albergue, nombre="Luna", codigo="CODFIRMA01", especie=Mascota.Especie.PERRO, sexo=Mascota.Sexo.HEMBRA, estado=Mascota.Estado.EN_PROCESO)
        self.solicitud = SolicitudAdopcion.objects.create(
            adoptante=self.adopter, mascota=self.mascota, albergue=self.albergue,
            estado=SolicitudAdopcion.Estado.APROBADA,
            estado_revision_veterinaria=SolicitudAdopcion.RevisionVeterinaria.APTA,
            fecha_recojo_programado=timezone.now() + timedelta(days=1),
        )
        self.contract = ContratoAdopcion.objects.create(
            solicitud=self.solicitud, estado=ContratoAdopcion.Estado.BORRADOR,
            modo_firma=ContratoAdopcion.ModoFirma.CODIGO,
            contenido_html="Contrato test",
            contenido_sha256="a" * 64,
            snapshot={"contratoNumero": "TEST-1", "terminos": "Prueba de términos.", "terminosVersion": "test-1",
                      "terminosAprobadosPor": "Equipo de prueba", "adoptanteNombre": "Ana Prueba",
                      "adoptanteDocumento": "12345678", "albergueNombre": "Albergue de prueba",
                      "albergueResponsable": "Responsable", "mascotaNombre": "Luna",
                      "mascotaEspecie": "Perro", "mascotaCodigo": "CODFIRMA01",
                      "generadoEn": timezone.now().isoformat()},
        )
        self.owner_client = APIClient(); self.owner_client.force_authenticate(self.owner)
        self.adopter_client = APIClient(); self.adopter_client.force_authenticate(self.adopter)
        self.admin_client = APIClient(); self.admin_client.force_authenticate(self.admin)
        self.sign_code_url = f"/api/contratos/{self.contract.public_id}/firma/codigo/"
        self.sign_confirm_url = f"/api/contratos/{self.contract.public_id}/firma/confirmar/"
        self.delivery_url = f"/api/contratos/solicitudes/{self.solicitud.pk}/entrega/"
        self.payload_delivery = {"confirma_entrega": True, "satisfaccion_entrega": 5, "entrega_observaciones": ""}

    def issue(self, user):
        return emitir_codigo(self.contract.pk, user, version_hash=self.contract.contenido_sha256)[0]

    def plaintext(self, record):
        return _cifrador().decrypt(record.codigo_cifrado.encode()).decode()

    def test_codes_are_distinct_private_notifications_and_roles_are_isolated(self):
        owner_code = self.issue(self.owner)
        adopter_code = self.issue(self.adopter)
        self.assertNotEqual(self.plaintext(owner_code), self.plaintext(adopter_code))
        owner_notice = self.owner_client.get("/api/acceso/notificaciones/").data["results"]
        adopter_notice = self.adopter_client.get("/api/acceso/notificaciones/").data["results"]
        other_adopter_client = APIClient(); other_adopter_client.force_authenticate(self.other_adopter)
        other_owner_client = APIClient(); other_owner_client.force_authenticate(self.other_owner)
        self.assertEqual([n["codigo_firma"] for n in owner_notice if n["tipo"] == "CODIGO_FIRMA"], [self.plaintext(owner_code)])
        self.assertEqual([n["codigo_firma"] for n in adopter_notice if n["tipo"] == "CODIGO_FIRMA"], [self.plaintext(adopter_code)])
        self.assertFalse(any(n["tipo"] == "CODIGO_FIRMA" for n in other_adopter_client.get("/api/acceso/notificaciones/").data["results"]))
        self.assertFalse(any(n["tipo"] == "CODIGO_FIRMA" for n in other_owner_client.get("/api/acceso/notificaciones/").data["results"]))
        self.assertEqual(self.admin_client.post(self.sign_code_url, {"version_hash": self.contract.contenido_sha256}, format="json").status_code, 403)

    def test_expiration_single_use_wrong_attempt_limit_and_redaction(self):
        record = self.issue(self.adopter)
        record.vence_en = timezone.now() - timedelta(seconds=1); record.save(update_fields=["vence_en"])
        response = self.adopter_client.get("/api/acceso/notificaciones/")
        record.refresh_from_db()
        self.assertFalse(record.codigo_cifrado)
        self.assertFalse(any(item["codigo_firma"] for item in response.data["results"] if item["tipo"] == "CODIGO_FIRMA"))
        record.creado_en = timezone.now() - timedelta(seconds=31); record.save(update_fields=["creado_en"])
        fresh = self.issue(self.adopter)
        for index in range(5):
            with self.assertRaises(Exception):
                invalid = "000001" if self.plaintext(fresh) == "000000" else "000000"
                confirmar_firma(self.contract.pk, self.adopter, invalid, self.contract.contenido_sha256, True)
        fresh.refresh_from_db()
        self.assertEqual(fresh.intentos, 5)
        self.assertIsNotNone(fresh.invalidado_en)
        self.assertFalse(fresh.codigo_cifrado)

    def test_resend_invalidates_old_code_and_successful_code_is_one_time(self):
        original = self.issue(self.adopter)
        original.creado_en = timezone.now() - timedelta(seconds=31); original.save(update_fields=["creado_en"])
        new_record, sent = emitir_codigo(self.contract.pk, self.adopter, reenviar=True, version_hash=self.contract.contenido_sha256)
        self.assertTrue(sent)
        original.refresh_from_db()
        self.assertFalse(original.codigo_cifrado)
        code = self.plaintext(new_record)
        confirmar_firma(self.contract.pk, self.adopter, code, self.contract.contenido_sha256, True)
        with self.assertRaises(Exception):
            confirmar_firma(self.contract.pk, self.adopter, code, self.contract.contenido_sha256, True)
        new_record.refresh_from_db()
        self.assertFalse(new_record.codigo_cifrado)
        self.assertTrue(new_record.usado_en)
        self.assertEqual(ConsentimientoFirmaContrato.objects.filter(contrato=self.contract).count(), 1)

    def test_resend_limit_and_code_request_api_never_returns_code(self):
        response = self.adopter_client.post(self.sign_code_url, {"version_hash": self.contract.contenido_sha256}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertNotIn("codigo", response.data)
        record = CodigoFirmaContrato.objects.get(notificacion__destinatario=self.adopter)
        for _ in range(3):
            record.creado_en = timezone.now() - timedelta(seconds=31)
            record.save(update_fields=["creado_en"])
            record, _ = emitir_codigo(self.contract.pk, self.adopter, reenviar=True, version_hash=self.contract.contenido_sha256)
        record.creado_en = timezone.now() - timedelta(seconds=31)
        record.save(update_fields=["creado_en"])
        with self.assertRaises(Throttled):
            emitir_codigo(self.contract.pk, self.adopter, reenviar=True, version_hash=self.contract.contenido_sha256)

    def test_generation_requires_veterinary_approval_and_scheduled_pickup(self):
        self.solicitud.fecha_recojo_programado = None
        self.solicitud.save(update_fields=["fecha_recojo_programado"])
        with self.assertRaises(ValidationError):
            crear_borrador(self.solicitud.pk, self.owner, modo_firma=ContratoAdopcion.ModoFirma.CODIGO)

    def test_generation_endpoint_creates_and_reuses_code_contract(self):
        self.contract.delete()
        factory = APIRequestFactory()
        view = GenerarContratoView.as_view()
        request = factory.post("/api/contratos/solicitudes/1/generar/", {"modo_firma": "CODIGO"}, format="json")
        force_authenticate(request, self.owner)
        response = view(request, solicitud_id=self.solicitud.pk)
        self.assertEqual(response.status_code, 201, getattr(response, "data", None))
        contract_id = response.data["public_id"]
        second_request = factory.post("/api/contratos/solicitudes/1/generar/", {"modo_firma": "CODIGO"}, format="json")
        force_authenticate(second_request, self.owner)
        second_response = view(second_request, solicitud_id=self.solicitud.pk)
        self.assertEqual(second_response.status_code, 200, second_response.data)
        self.assertEqual(second_response.data["public_id"], contract_id)
        self.assertEqual(ContratoAdopcion.objects.filter(solicitud=self.solicitud).count(), 1)
        self.solicitud.fecha_recojo_programado = timezone.now() + timedelta(days=1)
        self.solicitud.estado_revision_veterinaria = SolicitudAdopcion.RevisionVeterinaria.PENDIENTE
        self.solicitud.save(update_fields=["fecha_recojo_programado", "estado_revision_veterinaria"])
        with self.assertRaises(ValidationError):
            crear_borrador(self.solicitud.pk, self.owner, modo_firma=ContratoAdopcion.ModoFirma.CODIGO)

    def test_contract_list_filters_by_request_without_bypassing_account_permissions(self):
        mascota_ajena = Mascota.objects.create(
            albergue=self.otra_albergue, nombre="Nube", codigo="CODFIRMA02",
            especie=Mascota.Especie.GATO, sexo=Mascota.Sexo.HEMBRA,
            estado=Mascota.Estado.EN_PROCESO,
        )
        solicitud_ajena = SolicitudAdopcion.objects.create(
            adoptante=self.other_adopter, mascota=mascota_ajena, albergue=self.otra_albergue,
            estado=SolicitudAdopcion.Estado.APROBADA,
        )
        contrato_ajeno = ContratoAdopcion.objects.create(
            solicitud=solicitud_ajena, modo_firma=ContratoAdopcion.ModoFirma.CODIGO,
            contenido_html="Contrato ajeno", contenido_sha256="b" * 64,
        )
        endpoint = "/api/contratos/"

        titular = self.adopter_client.get(endpoint, {"solicitud_id": self.solicitud.pk})
        self.assertEqual(titular.status_code, 200)
        self.assertEqual([row["public_id"] for row in titular.data["results"]], [str(self.contract.public_id)])
        self.assertEqual(self.adopter_client.get(endpoint, {"solicitud_id": solicitud_ajena.pk}).data["results"], [])

        responsable_ajeno = APIClient()
        responsable_ajeno.force_authenticate(self.other_owner)
        propios = responsable_ajeno.get(endpoint, {"solicitud_id": solicitud_ajena.pk})
        self.assertEqual([row["public_id"] for row in propios.data["results"]], [str(contrato_ajeno.public_id)])
        self.assertEqual(responsable_ajeno.get(endpoint, {"solicitud_id": self.solicitud.pk}).data["results"], [])

        invalido = self.adopter_client.get(endpoint, {"solicitud_id": "no-es-id"})
        self.assertEqual(invalido.status_code, 400)

    def test_version_change_permissions_retry_idempotency_and_delivery_guard(self):
        code_record = self.issue(self.adopter)
        stale_code = self.plaintext(code_record)
        before, created = crear_borrador(self.solicitud.pk, self.owner, modo_firma=ContratoAdopcion.ModoFirma.CODIGO)
        self.assertFalse(created)
        self.assertEqual(before.public_id, self.contract.public_id)
        self.assertEqual(ContratoAdopcion.objects.filter(solicitud=self.solicitud).count(), 1)
        self.assertEqual(self.owner_client.post(self.delivery_url, self.payload_delivery, format="json").status_code, 409)
        forbidden = APIClient(); forbidden.force_authenticate(self.other_owner)
        self.assertEqual(forbidden.post(self.sign_code_url, {"version_hash": self.contract.contenido_sha256}, format="json").status_code, 404)
        with override_settings(ADOPTION_CONTRACT_TERMS="Términos actualizados.", ADOPTION_CONTRACT_TERMS_VERSION="test-2"):
            actualizada = sincronizar_version_codigo(self.contract.pk)
        self.assertNotEqual(actualizada.contenido_sha256, "a" * 64)
        code_record.refresh_from_db()
        self.assertFalse(code_record.codigo_cifrado)
        self.assertIsNotNone(code_record.invalidado_en)
        with self.assertRaises(Exception):
            confirmar_firma(self.contract.pk, self.adopter, stale_code, "a" * 64, True)
        self.assertFalse(self.adopter_client.get("/api/acceso/notificaciones/").data["results"][0].get("codigo_firma"))

    def test_both_current_version_signatures_generate_pdf_and_unlock_delivery(self):
        for user in (self.adopter, self.owner):
            record = self.issue(user)
            confirmar_firma(self.contract.pk, user, self.plaintext(record), self.contract.contenido_sha256, True)
        self.contract.refresh_from_db()
        self.assertEqual(self.contract.estado, ContratoAdopcion.Estado.FIRMADO)
        self.assertTrue(self.contract.documento_firmado)
        self.assertEqual(ConsentimientoFirmaContrato.objects.filter(contrato=self.contract, version_hash=self.contract.contenido_sha256).count(), 2)
        response = self.owner_client.post(self.delivery_url, self.payload_delivery, format="json")
        self.assertEqual(response.status_code, 200, response.data)
