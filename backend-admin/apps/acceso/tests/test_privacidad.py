from io import BytesIO
from unittest.mock import patch
from uuid import uuid4

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import OperationalError
from django.test import TestCase
from pypdf import PdfReader
from rest_framework.test import APIClient


class PrivacidadInternaTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.usuario = get_user_model().objects.create_user(
            username="adoptante-pruebas",
            email="adoptante@example.test",
            usuario_spring_id=821,
            rol="ADOPTANTE",
        )
        self.credencial = {"HTTP_X_INTERNAL_SECRET": settings.INTERNAL_API_SECRET}

    def test_pdf_combina_las_fuentes_y_se_entrega_como_descarga_privada(self):
        ruta = "/api/acceso/interno/privacidad/exportacion/pdf/"
        datos = {
            "usuario_spring_id": 821,
            "operacion_id": str(uuid4()),
            "spring_boot": {
                "cuenta": {"nombres": "Ana", "apellidos": "García", "acepto_terminos": True},
                "disponibilidad": [{"dia_semana": "MIERCOLES", "descripcion": "Disponible para coordinar."}],
            },
        }
        self.assertEqual(self.client.post(ruta, datos, format="json").status_code, 401)
        respuesta = self.client.post(ruta, datos, format="json", **self.credencial)
        self.addCleanup(respuesta.close)
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(respuesta["Content-Type"], "application/pdf")
        self.assertEqual(respuesta["Cache-Control"], "no-store")
        self.assertIn("attachment", respuesta["Content-Disposition"])
        lector = PdfReader(BytesIO(b"".join(respuesta.streaming_content)))
        texto = " ".join(pagina.extract_text() for pagina in lector.pages)
        for valor in ("Mis datos en Petly", "García", "adoptante@example.test", "Disponible para coordinar.", "Conservación de datos"):
            self.assertIn(valor, texto)

    def test_exportacion_reintenta_una_vez_ante_perdida_de_conexion(self):
        ruta = "/api/acceso/interno/privacidad/exportacion/pdf/"
        datos = {"usuario_spring_id": 821, "operacion_id": str(uuid4()), "spring_boot": {}}
        timeout = OperationalError(2003, "Conexión temporalmente no disponible")
        with (
            patch("apps.acceso.privacidad.connection.close") as cerrar,
            patch("apps.acceso.privacidad.sleep"),
            patch("apps.acceso.privacidad._exportar_datos", side_effect=[timeout, {}]) as exportar,
        ):
            respuesta = self.client.post(ruta, datos, format="json", **self.credencial)
            self.addCleanup(respuesta.close)
            self.assertEqual(respuesta.status_code, 200)
            self.assertEqual(respuesta["Content-Type"], "application/pdf")
            self.assertEqual(exportar.call_count, 2)
            cerrar.assert_called_once()

        with (
            patch("apps.acceso.privacidad.connection.close"),
            patch("apps.acceso.privacidad.sleep"),
            patch("apps.acceso.privacidad._exportar_datos", side_effect=timeout) as exportar,
        ):
            respuesta = self.client.post(ruta, datos, format="json", **self.credencial)
            self.assertEqual(respuesta.status_code, 503)
            self.assertEqual(exportar.call_count, 2)

    def test_portabilidad_y_baja_confirmada_del_adoptante(self):
        ruta_exportar = "/api/acceso/interno/privacidad/exportacion/"
        ruta_baja = "/api/acceso/interno/privacidad/baja/"
        datos = {"usuario_spring_id": 821}
        exportacion = self.client.post(ruta_exportar, datos, format="json", **self.credencial)
        self.assertEqual(exportacion.status_code, 200)
        self.assertEqual(exportacion.data["usuario"]["email"], "adoptante@example.test")
        self.assertNotIn("password", exportacion.data["usuario"])

        baja = {**datos, "operacion_id": str(uuid4()), "confirmar": False}
        self.assertEqual(self.client.post(ruta_baja, baja, format="json", **self.credencial).status_code, 400)
        self.usuario.refresh_from_db()
        self.assertTrue(self.usuario.is_active)

        baja["confirmar"] = True
        for _ in range(2):
            respuesta = self.client.post(ruta_baja, baja, format="json", **self.credencial)
            self.assertEqual(respuesta.status_code, 200, respuesta.data)
            self.assertEqual(respuesta.data["estado"], "COMPLETADA")
        self.usuario.refresh_from_db()
        self.assertFalse(self.usuario.is_active)
        self.assertEqual(self.usuario.email, "")
        self.assertIsNone(self.usuario.usuario_spring_id)
