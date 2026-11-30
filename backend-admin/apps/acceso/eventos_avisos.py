"""Notificaciones de cambio sin datos privados, persistidas junto al evento de adopción."""
import asyncio
import json
import time

from asgiref.sync import sync_to_async
from django.core.handlers.asgi import ASGIRequest
from django.db import DatabaseError, connection, transaction
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.http import StreamingHttpResponse
from rest_framework.decorators import api_view, permission_classes, renderer_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.renderers import JSONRenderer
from rest_framework_simplejwt.exceptions import InvalidToken

from .authentication import ComprobacionSesionNoDisponible, SpringBootJWTAuthentication

from .models import CanalAvisos, SolicitudEvento, User
from .notificaciones import MENSAJES, TIPOS_AVISO_DIRECTO

MAX_CAMBIOS = 64
INTERVALO = 0.25
LATIDO = 15
DURACION_MAXIMA = 600
HABILITACION_ALBERGUE = "albergue-habilitado"


@receiver(post_save, sender=SolicitudEvento, dispatch_uid="registrar_cambio_avisos")
def registrar_cambio_avisos(sender, instance, created, raw=False, using=None, **kwargs):
    if not created or raw:
        return
    marca = instance.solicitud_id
    if instance.tipo == SolicitudEvento.Tipo.ALTA_ALBERGUE_APROBADA:
        destinatario_id = instance.destinatario_id
        marca = HABILITACION_ALBERGUE
    elif instance.tipo == SolicitudEvento.Tipo.ALTA_ALBERGUE_RECIBIDA:
        destinatario_id = instance.destinatario_id
    elif not instance.visible_adoptante or instance.tipo not in MENSAJES:
        return
    elif instance.tipo in TIPOS_AVISO_DIRECTO:
        destinatario_id = instance.destinatario_id
    elif instance.solicitud_id:
        destinatario_id = instance.solicitud.adoptante_id
    else:
        return
    if not destinatario_id:
        return

    # La fila del canal serializa cambios concurrentes del mismo destinatario.
    # El lector solo ve revisiones confirmadas por la transacción.
    with transaction.atomic(using=using):
        canal, _ = CanalAvisos.objects.using(using).select_for_update().get_or_create(adoptante_id=destinatario_id)
        canal.solicitudes = [*canal.solicitudes, marca][-MAX_CAMBIOS:]
        canal.revision += 1
        canal.save(using=using, update_fields=["solicitudes", "revision"])


def mensaje(tipo, datos=None):
    return f"event: {tipo}\ndata: {json.dumps(datos or {}, separators=(',', ':'))}\n\n"


class FlujoAvisos:
    def __init__(self, destinatario_id, exp, auth=None):
        self.canal = CanalAvisos.objects.filter(pk=destinatario_id).values_list("revision", "solicitudes")
        self.revision = None
        self.vencimiento = min(exp, time.time() + DURACION_MAXIMA)
        self.ultimo_envio = time.monotonic()
        self.auth = auth

    def trama(self, canal):
        revision, solicitudes = canal or (0, [])
        if self.revision is None:
            self.revision = revision
            return mensaje("sincronizar")

        diferencia = revision - self.revision
        if diferencia:
            self.revision = revision
            self.ultimo_envio = time.monotonic()
            cambios = solicitudes[-diferencia:] if diferencia > 0 else []
            if HABILITACION_ALBERGUE in cambios and self.auth and self.auth.get("rol") == User.Rol.ADOPTANTE:
                return mensaje(HABILITACION_ALBERGUE)
            if diferencia < 0 or diferencia > len(solicitudes):
                return mensaje("sincronizar")
            afectadas = sorted({pk for pk in cambios if type(pk) is int})
            return mensaje("avisos", {"solicitudes": afectadas})
        if time.monotonic() - self.ultimo_envio >= LATIDO:
            self.ultimo_envio = time.monotonic()
            return ": latido\n\n"
        return None

    def sesion_vigente(self):
        sid = self.auth.get("sid") if self.auth is not None else None
        if sid is None:
            return True
        try:
            SpringBootJWTAuthentication.comprobar_sesion(sid, self.auth)
        except (InvalidToken, ComprobacionSesionNoDisponible):
            return False
        return True

    def puede_avisar_habilitacion(self):
        # Solo la conexión abierta antes del cambio recibe esta señal sin datos privados.
        # La promoción invalida el JWT para todas las operaciones, incluido el inicio de un flujo nuevo.
        auth = self.auth
        if not auth or not auth.get("sid") or type(auth.get("version")) is not int:
            return False
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    """SELECT 1 FROM sesiones_renovables s JOIN usuarios u ON u.id = s.usuario_id
                       WHERE s.id = %s AND u.id = %s AND s.token_version = %s
                         AND s.revocada_en IS NULL AND u.token_version = s.token_version + 1
                         AND u.rol = %s AND u.cuenta_eliminada = FALSE AND u.cuenta_suspendida = FALSE""",
                    [auth["sid"], auth["sub"], auth["version"], User.Rol.ALBERGUE],
                )
                return cursor.fetchone() is not None
        except DatabaseError:
            return False

    def iterar(self):
        while time.time() < self.vencimiento:
            trama = self.trama(self.canal.first())
            if trama:
                if trama == mensaje(HABILITACION_ALBERGUE):
                    if self.puede_avisar_habilitacion():
                        yield trama
                    return
                if not self.sesion_vigente():
                    return
                yield trama
            time.sleep(INTERVALO)

    async def iterar_async(self):
        sesion_vigente = sync_to_async(self.sesion_vigente)
        puede_avisar_habilitacion = sync_to_async(self.puede_avisar_habilitacion)
        while time.time() < self.vencimiento:
            trama = self.trama(await self.canal.afirst())
            if trama:
                if trama == mensaje(HABILITACION_ALBERGUE):
                    if await puede_avisar_habilitacion():
                        yield trama
                    return
                if not await sesion_vigente():
                    return
                yield trama
            await asyncio.sleep(INTERVALO)


class EventStreamRenderer(JSONRenderer):
    # La respuesta exitosa se transmite directamente. DRF negocia los errores HTTP.
    media_type = "text/event-stream"
    format = "sse"


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@renderer_classes([JSONRenderer, EventStreamRenderer])
def eventos_avisos(request):
    if request.user.rol not in (User.Rol.ADOPTANTE, User.Rol.ADMIN) or not request.user.is_active:
        raise PermissionDenied()
    flujo = FlujoAvisos(request.user.pk, request.auth["exp"], request.auth)
    iterador = flujo.iterar_async() if isinstance(request._request, ASGIRequest) else flujo.iterar()
    return StreamingHttpResponse(iterador, content_type="text/event-stream", headers={
        "Cache-Control": "private, no-store, no-transform",
        "X-Accel-Buffering": "no",
    })
