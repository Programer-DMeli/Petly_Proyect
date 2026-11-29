from unittest.mock import patch

from django.db import DatabaseError, connection
from django.test import TestCase
from rest_framework_simplejwt.exceptions import InvalidToken

from apps.acceso.authentication import ComprobacionSesionNoDisponible, SpringBootJWTAuthentication
from apps.acceso.eventos_avisos import FlujoAvisos
from .fixtures_spring import crear_tablas_spring, firmar_jwt_spring, registrar_sesion_spring


class SesionSpringTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        crear_tablas_spring()
        cls.sid = registrar_sesion_spring(321, version=4)

    def validar(self, **claims):
        return SpringBootJWTAuthentication().get_validated_token(
            firmar_jwt_spring(321, self.sid, **{"version": 4, **claims})
        )

    def test_acepta_jwt_renovado_con_el_mismo_contrato(self):
        self.assertEqual(self.validar()["sub"], "321")

    def test_rechaza_revocacion_y_version_anterior(self):
        with self.assertRaises(InvalidToken):
            self.validar(version=3)
        with connection.cursor() as cursor:
            cursor.execute("UPDATE sesiones_renovables SET revocada_en = CURRENT_TIMESTAMP")
        with self.assertRaises(InvalidToken):
            self.validar()

    def test_error_transitorio_es_503(self):
        with patch("apps.acceso.authentication.connection.cursor", side_effect=DatabaseError):
            with self.assertRaises(ComprobacionSesionNoDisponible):
                self.validar()

    def test_rechaza_cuenta_suspendida_aunque_el_token_este_vigente(self):
        self.assertEqual(self.validar()["sub"], "321")
        with connection.cursor() as cursor:
            cursor.execute("UPDATE usuarios SET cuenta_suspendida = TRUE WHERE id = 321")
        with self.assertRaises(InvalidToken):
            self.validar()

    def test_stream_abierto_deja_de_emitir_despues_de_revocar(self):
        token = self.validar()
        flujo = FlujoAvisos(1, token["exp"], token)
        self.assertTrue(flujo.sesion_vigente())
        with connection.cursor() as cursor:
            cursor.execute("UPDATE sesiones_renovables SET revocada_en = CURRENT_TIMESTAMP")
        self.assertFalse(flujo.sesion_vigente())
