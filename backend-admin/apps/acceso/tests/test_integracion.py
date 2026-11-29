import time
import urllib.error
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from .fixtures_spring import crear_tablas_spring, firmar_jwt_spring, registrar_sesion_spring


class SpringIdentityTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        crear_tablas_spring()
        cls.sid_albergue = registrar_sesion_spring(101, rol="ALBERGUE", correo="shelter@example.test")
        cls.sid_adoptante = registrar_sesion_spring(202, correo="authorized@example.test")

    @override_settings(SPRING_API_URL="http://127.0.0.1:8082/")
    @patch("apps.acceso.authentication.urllib.request.urlopen")
    def test_llamada_a_spring_usa_url_configurada(self, abrir):
        from apps.acceso.authentication import spring_get

        respuesta = abrir.return_value.__enter__.return_value
        respuesta.status = 200
        respuesta.read.return_value = b'{"ok": true}'
        self.assertEqual(spring_get("/api/albergue/perfiles", "Bearer prueba"), {"ok": True})
        peticion = abrir.call_args.args[0]
        self.assertEqual(peticion.full_url, "http://127.0.0.1:8082/api/albergue/perfiles")
        self.assertEqual(peticion.get_header("Authorization"), "Bearer prueba")

    def setUp(self):
        self.client = APIClient()

    def token(self, **changes):
        return firmar_jwt_spring(101, self.sid_albergue, rol="ALBERGUE", email="shelter@example.test", **changes)

    def test_valid_identity_has_no_local_password(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + self.token())
        response = self.client.get("/api/albergues/")
        self.assertEqual(response.status_code, 200)
        user = get_user_model().objects.get(usuario_spring_id=101)
        self.assertFalse(user.has_usable_password())
        self.assertNotEqual(user.pk, 101)
    def test_expired_invalid_and_wrong_purpose_rejected(self):
        for token in ["broken", self.token(exp=int(time.time())-1), self.token(type="password_reset"), self.token(aud="other")]:
            self.client.credentials(HTTP_AUTHORIZATION="Bearer " + token)
            self.assertEqual(self.client.get("/api/albergues/").status_code, 401)
        self.client.credentials()
        self.assertEqual(self.client.get("/api/albergues/").status_code, 401)
    @patch("apps.acceso.integracion.spring_get")
    def test_sharing_denied_after_revocation(self, profiles):
        from apps.albergues.models import Albergue
        owner = get_user_model().objects.create_user(
            username="shelter-sharing", usuario_spring_id=101, rol="ALBERGUE"
        )
        Albergue.objects.create(usuario=owner, nombre="Refugio de prueba", direccion="Lima")
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + self.token())
        profiles.return_value = {"vivienda": "Departamento", "tieneNinos": False}
        self.assertEqual(self.client.get("/api/acceso/perfiles-compartidos/202/").status_code, 200)
        profiles.side_effect = urllib.error.HTTPError("local", 403, "forbidden", {}, None)
        self.assertEqual(self.client.get("/api/acceso/perfiles-compartidos/202/").status_code, 403)
        from apps.acceso.authentication import AuthorityUnavailable
        profiles.side_effect = AuthorityUnavailable(status=403)
        self.assertEqual(self.client.get("/api/acceso/perfiles-compartidos/202/").status_code, 403)
        profiles.side_effect = AuthorityUnavailable()
        self.assertEqual(self.client.get("/api/acceso/perfiles-compartidos/202/").status_code, 503)
    def test_retired_business_auth_not_available(self):
        for route in ["negocio/auth/registro/", "negocio/auth/login/", "negocio/postulantes/", "negocio/solicitudes/", "negocio/interno/autorizacion/"]:
            self.assertEqual(self.client.post("/api/acceso/"+route, {}, format="json").status_code, 410)
        for route in ["postulantes/", "solicitudes/"]:
            self.assertEqual(self.client.post("/api/acceso/"+route, {}, format="json").status_code, 401)

    def test_business_staff_cannot_use_technical_login(self):
        from apps.acceso.forms import TechnicalAdminLoginForm
        from django.core.exceptions import ValidationError
        User = get_user_model()
        business = User.objects.create_user(username="business", password="private-test-only", is_staff=True, rol="ALBERGUE")
        with self.assertRaises(ValidationError):
            TechnicalAdminLoginForm().confirm_login_allowed(business)
        technical = User.objects.create_superuser(username="technical", password="private-test-only")
        TechnicalAdminLoginForm().confirm_login_allowed(technical)

    @patch("apps.acceso.integracion.spring_get")
    def test_lista_compartidos_y_rol_denegado(self, profiles):
        profiles.return_value = [{"adoptanteId":202,"correo":"authorized@example.test"}]
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + self.token())
        response = self.client.get('/api/acceso/perfiles-compartidos/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data[0]['adoptanteId'], 202)
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + firmar_jwt_spring(202, self.sid_adoptante))
        self.assertEqual(self.client.get('/api/acceso/perfiles-compartidos/').status_code, 403)
