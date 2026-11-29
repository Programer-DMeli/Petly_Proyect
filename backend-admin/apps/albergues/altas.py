from django.db import connection, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, serializers, status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.acceso.auditoria import registrar_evento_auditoria
from apps.acceso.models import User
from .models import Albergue, SolicitudAltaAlbergue
from .serializers import DatosInstitucionSerializer


class ConflictoAlta(APIException):
    status_code = status.HTTP_409_CONFLICT


class EsAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user.rol == User.Rol.ADMIN


class AltaSerializer(serializers.ModelSerializer):
    correo = serializers.EmailField(source="solicitante.email", read_only=True)

    class Meta:
        model = SolicitudAltaAlbergue
        fields = ("id", "correo", "datos", "estado", "motivo", "albergue_id", "revisada_en", "actualizado_en")
        read_only_fields = fields


class DecisionSerializer(serializers.Serializer):
    estado = serializers.ChoiceField(choices=("APROBADA", "RECHAZADA"))
    motivo = serializers.CharField(max_length=500, allow_blank=True, default="")
    actualizado_en = serializers.DateTimeField()

    def validate(self, attrs):
        if attrs["estado"] == SolicitudAltaAlbergue.Estado.RECHAZADA and not attrs["motivo"]:
            raise ValidationError({"motivo": "Indica por qué se rechazó la solicitud."})
        return attrs


class MiAltaAlbergueView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        if request.user.rol not in (User.Rol.ADOPTANTE, User.Rol.ALBERGUE):
            raise PermissionDenied()
        solicitud = SolicitudAltaAlbergue.objects.filter(solicitante=request.user).first()
        return Response({"solicitud": AltaSerializer(solicitud).data if solicitud else None})

    @transaction.atomic
    def post(self, request):
        usuario = User.objects.select_for_update().get(pk=request.user.pk)
        if usuario.rol != User.Rol.ADOPTANTE or request.user.rol != User.Rol.ADOPTANTE:
            raise PermissionDenied()
        if not usuario.usuario_spring_id or usuario.is_staff or usuario.is_superuser:
            raise PermissionDenied("Inicia sesión con tu cuenta de Petly para solicitar el alta.")
        if Albergue.objects.filter(usuario=usuario).exists():
            raise ConflictoAlta("Esta cuenta ya tiene un albergue vinculado.")
        datos = DatosInstitucionSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        solicitud = SolicitudAltaAlbergue.objects.filter(solicitante=usuario).first()
        if solicitud and solicitud.estado != SolicitudAltaAlbergue.Estado.RECHAZADA:
            raise ConflictoAlta("Ya hay una solicitud para esta cuenta.")
        solicitud, creada = SolicitudAltaAlbergue.objects.update_or_create(
            solicitante=usuario,
            defaults={
                "datos": datos.validated_data, "estado": SolicitudAltaAlbergue.Estado.PENDIENTE,
                "motivo": "", "revisada_por": None, "revisada_en": None,
            },
        )
        return Response(AltaSerializer(solicitud).data, status=status.HTTP_201_CREATED if creada else status.HTTP_200_OK)


class AltasAlberguesAdminView(generics.ListAPIView):
    permission_classes = [permissions.IsAuthenticated, EsAdmin]
    serializer_class = AltaSerializer
    queryset = SolicitudAltaAlbergue.objects.select_related("solicitante").order_by("-actualizado_en", "-pk")


class RevisarAltaAlbergueView(APIView):
    permission_classes = [permissions.IsAuthenticated, EsAdmin]

    @transaction.atomic
    def patch(self, request, pk):
        decision = DecisionSerializer(data=request.data)
        decision.is_valid(raise_exception=True)
        estado = decision.validated_data["estado"]
        vinculacion = get_object_or_404(SolicitudAltaAlbergue.objects.select_related("solicitante"), pk=pk)

        # Los dos servicios usan la misma MariaDB. Mantener el orden de bloqueos
        # Spring -> Django del cambio de rol administrativo.
        cuenta_spring = None
        if estado == SolicitudAltaAlbergue.Estado.APROBADA:
            with connection.cursor() as cursor:
                bloqueo = " FOR UPDATE" if connection.features.has_select_for_update else ""
                cursor.execute(
                    "SELECT rol FROM usuarios WHERE id = %s AND cuenta_eliminada = FALSE" + bloqueo,
                    [vinculacion.solicitante.usuario_spring_id],
                )
                cuenta_spring = cursor.fetchone()

        usuario = User.objects.select_for_update().get(pk=vinculacion.solicitante_id)
        solicitud = SolicitudAltaAlbergue.objects.select_for_update().get(pk=pk)
        if solicitud.estado == estado:
            return Response(AltaSerializer(solicitud).data)
        if solicitud.estado != SolicitudAltaAlbergue.Estado.PENDIENTE:
            raise ConflictoAlta("La solicitud ya fue revisada.")
        if solicitud.actualizado_en != decision.validated_data["actualizado_en"]:
            raise ConflictoAlta("La solicitud cambió. Vuelve a cargarla antes de revisarla.")

        if estado == SolicitudAltaAlbergue.Estado.APROBADA:
            if (cuenta_spring != (User.Rol.ADOPTANTE,) or usuario.rol != User.Rol.ADOPTANTE
                    or not usuario.is_active or usuario.is_staff or usuario.is_superuser
                    or usuario.usuario_spring_id != vinculacion.solicitante.usuario_spring_id
                    or Albergue.objects.filter(usuario=usuario).exists()):
                raise ConflictoAlta("La cuenta ya no está disponible para el alta de albergue.")
            solicitud.albergue = Albergue.objects.create(usuario=usuario, **solicitud.datos)
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE usuarios SET rol = %s, token_version = token_version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = %s",
                    [User.Rol.ALBERGUE, usuario.usuario_spring_id],
                )
            usuario.rol = User.Rol.ALBERGUE
            usuario.save(update_fields=["rol"])

        solicitud.estado = estado
        solicitud.motivo = decision.validated_data["motivo"]
        solicitud.revisada_por = request.user
        solicitud.revisada_en = timezone.now()
        solicitud.save()
        accion = "ALTA_ALBERGUE_APROBADA" if estado == SolicitudAltaAlbergue.Estado.APROBADA else "ALTA_ALBERGUE_RECHAZADA"
        registrar_evento_auditoria(request.user, accion, "SOLICITUD_ALBERGUE", solicitud.pk, solicitud.revisada_en)
        return Response(AltaSerializer(solicitud).data)
