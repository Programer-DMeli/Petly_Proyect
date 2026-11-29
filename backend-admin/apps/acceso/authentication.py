"""Autenticación JWT para validar tokens de Spring Boot (US-21)."""
import logging

from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from django.contrib.auth import get_user_model
from django.db import connection
from django.utils import timezone
from rest_framework.exceptions import APIException

User = get_user_model()
logger = logging.getLogger(__name__)


class ComprobacionSesionNoDisponible(APIException):
    status_code = 503
    default_detail = "No se pudo comprobar la sesión. Intenta nuevamente."


class SpringBootJWTAuthentication(JWTAuthentication):
    """
    Autenticación que valida tokens emitidos por Spring Boot.
    
    Spring Boot claims: sub=id, email, rol, iss=petly-spring, aud=petly-django
    Crea/actualiza User local para permisos Django sin duplicar contraseñas.
    """
    
    def get_validated_token(self, raw_token):
        """Validar token con clave de Spring Boot y verificar iss/aud."""
        from django.conf import settings
        from rest_framework_simplejwt.tokens import AccessToken
        from rest_framework_simplejwt.backends import TokenBackend
        from rest_framework_simplejwt.settings import api_settings
        import time
        
        jwt_secret = getattr(settings, 'SPRING_JWT_SECRET', None) or getattr(settings, 'JWT_SECRET', None) or getattr(settings, 'SIMPLE_JWT', {}).get('VERIFYING_KEY')
        if not jwt_secret:
            raise InvalidToken("Clave de verificación Spring Boot no configurada")
        
        # Usar TokenBackend directamente con la clave de Spring Boot
        # Verificar expiration, issuer y audience
        token_backend = TokenBackend(
            algorithm=api_settings.ALGORITHM,
            signing_key=jwt_secret,
            verifying_key=jwt_secret,
            audience="petly-django",  # Verificar audience en decode
            issuer="petly-spring",    # Verificar issuer en decode
            leeway=api_settings.LEEWAY,
        )
        
        try:
            payload = token_backend.decode(raw_token, verify=True)
        except Exception as e:
            raise InvalidToken(f"Token inválido: {str(e)}")
        
        # Verificar expiration manualmente (por si TokenBackend no lo hace)
        exp = payload.get("exp")
        if exp is not None:
            if exp < int(time.time()):
                raise InvalidToken("Token expirado")
        
        # Verificar audience manualmente (TokenBackend solo verifica string, no lista)
        aud = payload.get("aud")
        if isinstance(aud, list):
            if "petly-django" not in aud:
                raise InvalidToken("Audience inválido para token Spring Boot")
        elif aud != "petly-django":
            raise InvalidToken("Audience inválido para token Spring Boot")
        
        # Verificar tipo de token (debe ser "access" para endpoints de API)
        token_type = payload.get("type")
        if token_type != "access":
            raise InvalidToken(f"Tipo de token inválido: se esperaba 'access', recibido '{token_type}'")
        
        sid = payload.get("sid")
        self.comprobar_estado_cuenta(payload)
        if sid is not None:
            self.comprobar_sesion(sid, payload)

        # Crear AccessToken con el payload validado
        token = AccessToken()
        token.payload = payload
        return token

    @staticmethod
    def comprobar_estado_cuenta(payload):
        """Comprueba versión y suspensión contra la identidad Spring compartida."""
        from django.db import DatabaseError

        try:
            usuario_id = int(payload["sub"])
            version = payload.get("version")
            if type(version) is not int:
                raise ValueError()
        except (KeyError, ValueError, TypeError):
            raise InvalidToken("Identidad inválida")

        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    """SELECT token_version, cuenta_suspendida, suspension_hasta
                       FROM usuarios WHERE id = %s""",
                    [usuario_id],
                )
                cuenta = cursor.fetchone()
        except DatabaseError as error:
            logger.warning("Fallo de BD al comprobar cuenta: tipo=%s código=%s",
                           type(error).__name__, error.args[0] if error.args and type(error.args[0]) is int else None)
            raise ComprobacionSesionNoDisponible() from error

        if not cuenta or cuenta[0] != version:
            raise InvalidToken("Sesión revocada")
        suspendida, hasta = cuenta[1], cuenta[2]
        if hasta is not None and timezone.is_naive(hasta):
            hasta = timezone.make_aware(hasta, timezone.get_current_timezone())
        if suspendida and (hasta is None or hasta > timezone.now()):
            raise InvalidToken("Cuenta suspendida")
    
    @staticmethod
    def comprobar_sesion(sid, payload):
        from django.db import DatabaseError
        from uuid import UUID

        try:
            if str(UUID(sid)) != sid or type(payload.get("version")) is not int:
                raise ValueError()
            usuario_id = int(payload["sub"])
        except (KeyError, ValueError, TypeError, AttributeError):
            raise InvalidToken("Sesión inválida")
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    """SELECT 1 FROM sesiones_renovables s JOIN usuarios u ON u.id = s.usuario_id
                       WHERE s.id = %s AND u.id = %s AND u.token_version = %s
                         AND s.token_version = u.token_version AND s.revocada_en IS NULL""",
                    [sid, usuario_id, payload["version"]],
                )
                activa = cursor.fetchone()
        except DatabaseError as error:
            logger.warning("Fallo de BD al comprobar sesión: tipo=%s código=%s",
                           type(error).__name__, error.args[0] if error.args and type(error.args[0]) is int else None)
            raise ComprobacionSesionNoDisponible() from error
        if not activa:
            raise InvalidToken("Sesión revocada")

    def get_user(self, validated_token):
        """Obtener/crear usuario local desde claims de Spring Boot."""
        try:
            user_id = validated_token.get("sub")
            email = validated_token.get("email", "")
            rol = validated_token.get("rol", "ADOPTANTE")
            
            if not user_id:
                raise InvalidToken("Token sin claim 'sub' (user_id)")
            
            # Get or create local User para permisos Django usando usuario_spring_id
            user, created = User.objects.get_or_create(
                usuario_spring_id=user_id,
                defaults={
                    "username": email or f"user_{user_id}",
                    "email": email,
                    "rol": rol,
                    "is_active": True,
                }
            )
            
            # Actualizar rol si cambió
            if not created and user.rol != rol:
                # Una aprobación pudo cambiar rol y versión mientras se autenticaba esta petición.
                self.comprobar_estado_cuenta(validated_token)
                user.rol = rol
                user.save(update_fields=["rol"])
            
            # Usuario de Spring Boot no debe tener contraseña usable localmente
            if created or user.has_usable_password():
                user.set_unusable_password()
                user.save(update_fields=["password"])
            
            return user
            
        except User.DoesNotExist:
            raise InvalidToken("Usuario no encontrado")
        except Exception as e:
            raise InvalidToken(f"Error validando token: {str(e)}")


def comprobar_suspension_spring(usuario_id):
    """Niega identidades locales vinculadas a una cuenta Spring suspendida."""
    from django.db import DatabaseError

    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT cuenta_suspendida, suspension_hasta FROM usuarios WHERE id = %s",
                [usuario_id],
            )
            cuenta = cursor.fetchone()
    except DatabaseError as error:
        raise ComprobacionSesionNoDisponible() from error

    if not cuenta:
        raise InvalidToken("Usuario Spring no encontrado")
    suspendida, hasta = cuenta
    if hasta is not None and timezone.is_naive(hasta):
        hasta = timezone.make_aware(hasta, timezone.get_current_timezone())
    if suspendida and (hasta is None or hasta > timezone.now()):
        raise InvalidToken("Cuenta suspendida")


class DjangoJWTAuthentication(JWTAuthentication):
    """
    Autenticación para tokens emitidos por Django (adoptante móvil).
    Valida issuer=petly-django, audience=petly-mobile.
    """
    
    def get_validated_token(self, raw_token):
        token = super().get_validated_token(raw_token)
        
        # Verificar issuer y audience de Django
        if token.get("iss") != "petly-django":
            raise InvalidToken("Issuer inválido para token Django")
        if token.get("aud") != "petly-mobile":
            raise InvalidToken("Audience inválido para token Django")
        
        return token

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if user.usuario_spring_id:
            comprobar_suspension_spring(user.usuario_spring_id)
        return user


class DualJWTAuthentication(JWTAuthentication):
    """
    Autenticación que intenta:
    1. Token Django (adoptante móvil): iss=petly-django, aud=petly-mobile
    2. Token Spring Boot (admin/albergue): iss=petly-spring, aud=petly-django
    """
    
    def authenticate(self, request):
        # 1. Intentar token Django (adoptante móvil)
        try:
            django_auth = DjangoJWTAuthentication()
            return django_auth.authenticate(request)
        except (InvalidToken, TokenError):
            pass
        
        # 2. Intentar token Spring Boot (admin/albergue)
        try:
            spring_auth = SpringBootJWTAuthentication()
            return spring_auth.authenticate(request)
        except (InvalidToken, TokenError):
            return None


# --- Spring Boot integration (US-18, US-46) ---
import urllib.request
import urllib.error
import json
from django.conf import settings


class AuthorityUnavailable(Exception):
    """Spring Boot no responde o devuelve error."""
    def __init__(self, message="Spring no está disponible.", status=None):
        super().__init__(message)
        self.status = status


def spring_get(path: str, auth_header: str | None = None, timeout: float = 3.0):
    """
    Llama a Spring Boot (GET) y devuelve JSON decodificado.
    Lanza AuthorityUnavailable si no hay respuesta 2xx.
    """
    base = settings.SPRING_API_URL.rstrip("/")
    url = f"{base}{path}"
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    if auth_header:
        req.add_header("Authorization", auth_header)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if 200 <= resp.status < 300:
                data = resp.read().decode("utf-8")
                return json.loads(data) if data else {}
            raise AuthorityUnavailable(f"Spring {resp.status}: {resp.read().decode()}")
    except urllib.error.HTTPError as e:
        raise AuthorityUnavailable(f"Spring HTTP {e.code}", status=e.code) from e
    except Exception as e:
        raise AuthorityUnavailable(f"Spring inalcanzable: {e}")


def spring_autorizacion_vigente(adoptante_id: int, albergue_id: int, timeout: float = 3.0) -> bool:
    """Consulta a Spring, autoridad única de los consentimientos de perfil."""
    from urllib.parse import urlencode

    base = getattr(settings, "SPRING_API_URL", "http://127.0.0.1:8080").rstrip("/")
    query = urlencode({"adoptanteId": adoptante_id, "albergueId": albergue_id})
    req = urllib.request.Request(
        f"{base}/api/interno/autorizaciones?{query}",
        headers={"Accept": "application/json", "X-Internal-Secret": settings.INTERNAL_API_SECRET},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            data = json.loads(response.read().decode("utf-8"))
            return data.get("autorizado") is True
    except urllib.error.HTTPError as error:
        raise AuthorityUnavailable(f"Spring HTTP {error.code}: {error.read().decode()}")
    except Exception as error:
        raise AuthorityUnavailable(f"Spring inalcanzable: {error}")
