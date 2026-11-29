import time
from uuid import uuid4

import jwt
from django.conf import settings
from django.db import connection


def crear_tablas_spring():
    """Crea el esquema de Flyway que necesitan estas pruebas Django."""
    with connection.cursor() as cursor:
        cursor.execute("""CREATE TABLE usuarios (
            id BIGINT PRIMARY KEY, correo VARCHAR(255), telefono VARCHAR(20), rol VARCHAR(20),
            token_version INT NOT NULL, cuenta_suspendida BOOLEAN DEFAULT FALSE, suspension_hasta DATETIME
        )""")
        cursor.execute("""CREATE TABLE sesiones_renovables (
            id VARCHAR(36) PRIMARY KEY, usuario_id BIGINT NOT NULL,
            token_version INT NOT NULL, revocada_en DATETIME
        )""")


def registrar_sesion_spring(usuario_id, *, version=0, rol="ADOPTANTE", correo="", telefono=""):
    sid = str(uuid4())
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO usuarios (id, correo, telefono, rol, token_version) VALUES (%s, %s, %s, %s, %s)",
            [usuario_id, correo, telefono, rol, version],
        )
        cursor.execute(
            "INSERT INTO sesiones_renovables (id, usuario_id, token_version) VALUES (%s, %s, %s)",
            [sid, usuario_id, version],
        )
    return sid


def firmar_jwt_spring(usuario_id, sid, **claims):
    ahora = int(time.time())
    payload = {
        "sub": str(usuario_id),
        "sid": sid,
        "version": 0,
        "type": "access",
        "rol": "ADOPTANTE",
        "iss": "petly-spring",
        "aud": ["petly-api", "petly-django"],
        "iat": ahora,
        "exp": ahora + 300,
    }
    return jwt.encode({**payload, **claims}, settings.SPRING_JWT_SECRET, algorithm="HS256")
