"""Bandeja del adoptante: solicitudes, mascotas y eventos de adopción.

El evento y la transición se guardan en la misma transacción: no se generan
avisos duplicados ni se notifican decisiones que hayan sido revertidas.
"""
import secrets
from datetime import timedelta

from django.conf import settings
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import CriteriosAviso, SolicitudEvento, User
from apps.mascotas.models import Mascota


MENSAJES = {
    "NUEVA_MASCOTA": "Un albergue publicó una mascota disponible para adopción. ¡Conócela!",
    "NUEVA_COINCIDENCIA": "Una nueva mascota coincide con tus criterios guardados. ¡Conócela!",
    "NUEVO_EVENTO_ADOPCION": "Un albergue publicó un nuevo evento de adopción.",
    "SOLICITUD_CREADA": "El albergue recibió tu solicitud y está pendiente de revisión.",
    "OBSERVADA": "El albergue necesita que revises las observaciones de tu solicitud.",
    "APROBADA": "¡Tu solicitud fue aprobada! Coordina los siguientes pasos con el albergue.",
    "VETERINARIA_APTA": "La revisión veterinaria aprobó a la mascota para la adopción.",
    "VETERINARIA_OBSERVADA": "La revisión veterinaria dejó observaciones sobre la mascota.",
    "VETERINARIA_RECHAZADA": "La mascota no fue aprobada en la revisión veterinaria.",
    "RECOJO_PROGRAMADO": "El recojo de tu mascota quedó programado. Revisa el mensaje del albergue.",
    "RECHAZADA": "El albergue no aprobó tu solicitud. Revisa el motivo de la decisión.",
    "CANCELADA": "Tu solicitud fue cancelada.",
    "CONTRATO_GENERADO": "Se ha preparado el contrato de tu adopción.",
    "CONTRATO_ENVIADO": "Tu contrato de adopción está listo para firmar.",
    "CONTRATO_FIRMADO": "Se registró la firma del contrato de adopción.",
    "CODIGO_FIRMA": "Código privado para revisar y firmar el contrato de adopción.",
    "CONTRATO_RECHAZADO": "El contrato de adopción fue rechazado.",
    "CONTRATO_EXPIRADO": "El contrato de adopción venció. Contacta con el albergue.",
    "SEGUIMIENTO_PROGRAMADO": "El albergue agregó una actividad al cronograma de adopción.",
    "RECORDATORIO_REPORTE": "Tu reporte de bienestar vence en los próximos días. Revisa la fecha límite.",
    "REPORTE_1_DIA": "Tu reporte de bienestar vence mañana. Envíalo antes de la fecha límite.",
    "INCUMPLIMIENTO_REPORTE": "El albergue emitió una alerta por un reporte de bienestar vencido.",
    "ENTREGADA": "La entrega de tu mascota quedó registrada. ¡Gracias por adoptar!",
}

TIPOS_AVISO_MASCOTA = (SolicitudEvento.Tipo.NUEVA_MASCOTA, SolicitudEvento.Tipo.NUEVA_COINCIDENCIA)
TIPOS_AVISO_DIRECTO = (*TIPOS_AVISO_MASCOTA, SolicitudEvento.Tipo.NUEVO_EVENTO_ADOPCION,
                       SolicitudEvento.Tipo.CODIGO_FIRMA_CONTRATO)

MENSAJES_ALBERGUE = {
    "PUBLICACION_LISTA": "Tu publicación está lista para compartir.",
    "SOLICITUD_CREADA": "Recibiste una nueva solicitud de adopción.",
    "OBSERVADA": "La solicitud quedó observada.",
    "APROBADA": "La solicitud fue aprobada.",
    "VETERINARIA_APTA": "La mascota quedó apta para adopción.",
    "VETERINARIA_OBSERVADA": "La revisión veterinaria quedó observada.",
    "VETERINARIA_RECHAZADA": "La revisión veterinaria fue rechazada.",
    "RECOJO_PROGRAMADO": "El recojo quedó programado y se envió un mensaje al adoptante.",
    "RECHAZADA": "La solicitud fue rechazada.",
    "CANCELADA": "El adoptante canceló su solicitud.",
    "CONTRATO_GENERADO": "Se preparó el contrato de adopción.",
    "CONTRATO_ENVIADO": "El contrato fue enviado para firma.",
    "CONTRATO_FIRMADO": "Se registró la firma del contrato.",
    "CODIGO_FIRMA": "Código privado para revisar y firmar el contrato de adopción.",
    "CONTRATO_RECHAZADO": "El contrato fue rechazado.",
    "CONTRATO_EXPIRADO": "El contrato venció.",
    "ENTREGADA": "Se registró la entrega de la mascota.",
    "INCUMPLIMIENTO_REPORTE": "Se emitió una alerta por un reporte de bienestar vencido.",
}


ALTA_APROBADA = SolicitudEvento.Tipo.ALTA_ALBERGUE_APROBADA


def campo_lectura(usuario, tipo=None):
    return "leido_albergue_en" if usuario.rol == User.Rol.ALBERGUE and tipo != ALTA_APROBADA else "leido_en"


class NotificacionSerializer(serializers.ModelSerializer):
    solicitud_id = serializers.IntegerField(read_only=True)
    seguimiento_id = serializers.IntegerField(read_only=True)
    evento_adopcion_id = serializers.IntegerField(read_only=True)
    publicacion_afiche_id = serializers.IntegerField(read_only=True)
    solicitud_alta_id = serializers.IntegerField(read_only=True)
    programado_para = serializers.DateTimeField(source="seguimiento.programado_para", read_only=True, default=None)
    fecha_limite = serializers.DateTimeField(source="seguimiento.programado_para", read_only=True, default=None)
    mascota_id = serializers.SerializerMethodField()
    mascota_nombre = serializers.SerializerMethodField()
    albergue_nombre = serializers.SerializerMethodField()
    estado_actual = serializers.SerializerMethodField()
    titulo = serializers.CharField(source="get_tipo_display", read_only=True)
    mensaje = serializers.SerializerMethodField()
    leido_en = serializers.SerializerMethodField()
    codigo_firma = serializers.SerializerMethodField()
    codigo_firma_vence_en = serializers.SerializerMethodField()
    codigo_firma_version = serializers.SerializerMethodField()

    class Meta:
        model = SolicitudEvento
        fields = ["id", "solicitud_id", "seguimiento_id", "evento_adopcion_id", "publicacion_afiche_id", "solicitud_alta_id", "programado_para", "fecha_limite", "mascota_id", "mascota_nombre", "albergue_nombre",
                  "tipo", "titulo", "mensaje", "descripcion", "estado_nuevo", "estado_actual",
                  "ocurrido_en", "leido_en", "codigo_firma", "codigo_firma_vence_en", "codigo_firma_version"]

    def _codigo_privado(self, evento):
        if evento.tipo != SolicitudEvento.Tipo.CODIGO_FIRMA_CONTRATO:
            return None
        return getattr(evento, "codigo_firma_privado", None)

    def get_codigo_firma(self, evento):
        codigo = self._codigo_privado(evento)
        if not codigo:
            return None
        from apps.contratos.firmas_codigo import codigo_para_notificacion
        return codigo_para_notificacion(evento, self.context["request"].user)

    def get_codigo_firma_vence_en(self, evento):
        codigo = self._codigo_privado(evento)
        return codigo.vence_en if codigo and self.get_codigo_firma(evento) else None

    def get_codigo_firma_version(self, evento):
        codigo = self._codigo_privado(evento)
        return codigo.version_hash if codigo and self.get_codigo_firma(evento) else None

    def get_mascota_id(self, evento):
        if evento.evento_adopcion_id or evento.publicacion_afiche_id or evento.solicitud_alta_id:
            return None
        return evento.mascota_coincidente_id or evento.solicitud.mascota_id

    def get_mascota_nombre(self, evento):
        if evento.evento_adopcion_id or evento.publicacion_afiche_id or evento.solicitud_alta_id:
            return ""
        return (evento.mascota_coincidente or evento.solicitud.mascota).nombre

    def get_albergue_nombre(self, evento):
        if evento.solicitud_alta_id:
            return evento.solicitud_alta.datos.get("nombre", "")
        if evento.publicacion_afiche_id:
            return evento.publicacion_afiche.albergue.nombre
        if evento.evento_adopcion_id:
            return evento.evento_adopcion.albergue.nombre
        return (evento.mascota_coincidente.albergue if evento.mascota_coincidente_id else evento.solicitud.albergue).nombre

    def get_estado_actual(self, evento):
        if evento.solicitud_alta_id:
            return evento.solicitud_alta.estado
        if evento.publicacion_afiche_id:
            return "LISTO"
        if evento.evento_adopcion_id:
            actividad = evento.evento_adopcion
            if actividad.cancelado:
                return "CANCELADO"
            ahora = timezone.now()
            if actividad.fin <= ahora:
                return "FINALIZADO"
            return "EN_CURSO" if actividad.inicio <= ahora else "PROGRAMADO"
        return evento.mascota_coincidente.estado if evento.mascota_coincidente_id else evento.solicitud.estado

    def get_mensaje(self, evento):
        if evento.tipo == SolicitudEvento.Tipo.CODIGO_FIRMA_CONTRATO:
            return "Usa este código dentro de Petly para confirmar que revisaste el contrato y su versión."
        if evento.tipo == ALTA_APROBADA:
            return "Inicia sesión con tu cuenta de Petly para ingresar al panel de tu albergue."
        if evento.solicitud_alta_id:
            return f"{self.get_albergue_nombre(evento)} envió una solicitud de alta. Revisa los datos del albergue."
        if evento.publicacion_afiche_id:
            return evento.publicacion_afiche.texto_publicacion.get("titulo") or MENSAJES_ALBERGUE[evento.tipo]
        if evento.evento_adopcion_id:
            return evento.evento_adopcion.titulo
        usuario = self.context["request"].user
        mensajes = MENSAJES_ALBERGUE if usuario.rol == User.Rol.ALBERGUE else MENSAJES
        return mensajes[evento.tipo]

    def get_leido_en(self, evento):
        valor = getattr(evento, campo_lectura(self.context["request"].user, evento.tipo))
        return serializers.DateTimeField().to_representation(valor)


class CriteriosAvisoSerializer(serializers.ModelSerializer):
    class Meta:
        model = CriteriosAviso
        fields = ["activo", "especie", "tamanio", "temperamento", "edad_min_meses", "edad_max_meses"]
        extra_kwargs = {field: {"required": True} for field in fields}

    def validate(self, attrs):
        low, high = attrs.get("edad_min_meses"), attrs.get("edad_max_meses")
        if any(n is not None and n > 600 for n in (low, high)):
            raise serializers.ValidationError("La edad debe estar entre 0 y 600 meses.")
        if low is not None and high is not None and low > high:
            raise serializers.ValidationError("La edad mínima supera la máxima.")
        return attrs


class NotificacionPagination(PageNumberPagination):
    page_size = 30


class FeedInternoCoincidenciasView(APIView):
    """Feed privado por cursor para que Spring entregue avisos nuevos por email."""

    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        secreto_configurado = settings.INTERNAL_API_SECRET
        secreto_recibido = request.headers.get("X-Internal-Secret", "")
        if not secreto_configurado:
            return Response(
                {"detail": "La integración interna de avisos no está configurada."},
                status=503,
            )
        if not secreto_recibido or not secrets.compare_digest(secreto_recibido, secreto_configurado):
            return Response({"detail": "Credenciales de servicio inválidas."}, status=401)

        try:
            after_id = max(0, int(request.query_params.get("after_id", "0")))
            limit = int(request.query_params.get("limit", "100"))
        except (TypeError, ValueError):
            return Response({"detail": "El cursor y el límite deben ser números enteros."}, status=400)
        if not 1 <= limit <= 200:
            return Response({"detail": "El límite debe estar entre 1 y 200."}, status=400)

        eventos = (
            SolicitudEvento.objects.filter(
                pk__gt=after_id,
                tipo=SolicitudEvento.Tipo.NUEVA_COINCIDENCIA,
                destinatario__usuario_spring_id__isnull=False,
                mascota_coincidente__estado=Mascota.Estado.DISPONIBLE,
            )
            .select_related("destinatario", "mascota_coincidente", "mascota_coincidente__albergue")
            .order_by("pk")[:limit]
        )
        return Response([
            {
                "evento_id": evento.pk,
                "adoptante_spring_id": evento.destinatario.usuario_spring_id,
                "mascota_id": evento.mascota_coincidente_id,
                "mascota_nombre": evento.mascota_coincidente.nombre,
                "albergue_nombre": evento.mascota_coincidente.albergue.nombre,
                "ocurrido_en": evento.ocurrido_en,
            }
            for evento in eventos
        ])


class NotificacionViewSet(viewsets.GenericViewSet):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = NotificacionSerializer
    pagination_class = NotificacionPagination

    def get_queryset(self):
        qs = SolicitudEvento.objects.select_related(
            "solicitud__mascota", "solicitud__albergue", "mascota_coincidente__albergue",
            "seguimiento", "evento_adopcion__albergue", "publicacion_afiche__albergue", "solicitud_alta",
            "codigo_firma_privado__contrato",
        )
        usuario = self.request.user
        alta_propia = Q(destinatario=usuario, solicitud_alta__solicitante=usuario, tipo=ALTA_APROBADA)
        if usuario.rol == User.Rol.ADMIN:
            return SolicitudEvento.objects.filter(
                destinatario=usuario, tipo=SolicitudEvento.Tipo.ALTA_ALBERGUE_RECIBIDA,
                solicitud_alta__isnull=False,
            ).select_related("solicitud_alta").order_by("-ocurrido_en", "-id")
        if usuario.rol == User.Rol.ALBERGUE:
            return qs.filter(
                alta_propia | Q(tipo=SolicitudEvento.Tipo.CODIGO_FIRMA_CONTRATO, destinatario=usuario) | (Q(tipo__in=set(MENSAJES_ALBERGUE) - {SolicitudEvento.Tipo.CODIGO_FIRMA_CONTRATO}) &
                    (Q(solicitud__albergue__usuario=usuario) | Q(publicacion_afiche__albergue__usuario=usuario))),
            ).order_by("-ocurrido_en", "-id")
        if usuario.rol != User.Rol.ADOPTANTE:
            return qs.none()
        ahora = timezone.now()
        ventana_recordatorio = Q(
            seguimiento__requiere_reporte=True,
            seguimiento__programado_para__gt=ahora,
            seguimiento__programado_para__lte=ahora + timedelta(hours=settings.RECORDATORIOS_ANTICIPACION_HORAS),
            seguimiento__solicitud__estado="ENTREGADA",
            seguimiento__reporte_bienestar__isnull=True,
            seguimiento__solicitud__expediente_post_adopcion__cerrado_en__isnull=True,
        ) & ~Q(seguimiento__estado="CANCELADO")
        ventana_tres_dias = ventana_recordatorio & Q(
            seguimiento__programado_para__gt=ahora + timedelta(hours=24),
        )
        ventana_un_dia = ventana_recordatorio & Q(
            seguimiento__programado_para__lte=ahora + timedelta(hours=24),
        )
        avisos_adopcion = (
            Q(tipo=SolicitudEvento.Tipo.CODIGO_FIRMA_CONTRATO, destinatario=usuario)
            | (Q(visible_adoptante=True, tipo__in=MENSAJES)
            & (Q(solicitud__adoptante=usuario) | Q(destinatario=usuario, tipo__in=TIPOS_AVISO_DIRECTO))
            & (Q(evento_adopcion__isnull=True) | Q(evento_adopcion__albergue__activo=True))
            & (~Q(tipo=SolicitudEvento.Tipo.RECORDATORIO_REPORTE) | ventana_tres_dias)
            & (~Q(tipo=SolicitudEvento.Tipo.REPORTE_1_DIA) | ventana_un_dia)
            )
        )
        return qs.filter(alta_propia | avisos_adopcion).order_by("-ocurrido_en", "-id")

    @action(detail=False, methods=["get", "put"], url_path="criterios")
    def criterios(self, request):
        if request.user.rol != User.Rol.ADOPTANTE:
            raise PermissionDenied("Solo los adoptantes pueden guardar criterios.")
        instance = CriteriosAviso.objects.filter(adoptante=request.user).first()
        if request.method == "GET":
            return Response(CriteriosAvisoSerializer(instance or CriteriosAviso(activo=True)).data)
        serializer = CriteriosAvisoSerializer(instance, data=request.data)
        serializer.is_valid(raise_exception=True)
        instance, _ = CriteriosAviso.objects.update_or_create(
            adoptante=request.user, defaults=serializer.validated_data,
        )
        return Response(CriteriosAvisoSerializer(instance).data)

    def list(self, request):
        from apps.contratos.firmas_codigo import redactar_codigos_vencidos
        redactar_codigos_vencidos()
        qs = self.get_queryset()
        page = self.paginate_queryset(qs)
        response = self.get_paginated_response(self.get_serializer(page, many=True).data)
        response.data["no_leidas"] = self.sin_leer(qs).count()
        response["Cache-Control"] = "private, no-store"
        return response

    def sin_leer(self, qs):
        if self.request.user.rol == User.Rol.ALBERGUE:
            return qs.filter(Q(tipo=ALTA_APROBADA, leido_en__isnull=True)
                             | (~Q(tipo=ALTA_APROBADA) & Q(leido_albergue_en__isnull=True)))
        return qs.filter(leido_en__isnull=True)

    @action(detail=False, methods=["get"], url_path="no-leidas")
    def no_leidas(self, request):
        response = Response({"no_leidas": self.sin_leer(self.get_queryset()).count()})
        response["Cache-Control"] = "private, no-store"
        return response

    @action(detail=True, methods=["post"], url_path="leer")
    def leer(self, request, pk=None):
        evento = self.get_object()
        # Reintentar conserva la fecha de la primera lectura.
        campo = campo_lectura(request.user, evento.tipo)
        self.sin_leer(self.get_queryset()).filter(pk=evento.pk).update(**{campo: timezone.now()})
        evento.refresh_from_db()
        return Response(self.get_serializer(evento).data)

    @action(detail=False, methods=["post"], url_path="leer-todas")
    def leer_todas(self, request):
        sin_leer = self.sin_leer(self.get_queryset())
        ahora = timezone.now()
        if request.user.rol == User.Rol.ALBERGUE:
            actualizadas = sin_leer.filter(tipo=ALTA_APROBADA, leido_en__isnull=True).update(leido_en=ahora)
            actualizadas += sin_leer.exclude(tipo=ALTA_APROBADA).filter(leido_albergue_en__isnull=True).update(
                leido_albergue_en=ahora,
            )
        else:
            actualizadas = sin_leer.update(leido_en=ahora)
        return Response({"actualizadas": actualizadas})
