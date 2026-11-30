import logging
from functools import partial

from django.db import connection, transaction
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, serializers, status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.acceso.auditoria import registrar_evento_auditoria
from apps.acceso.models import SolicitudEvento, User
from .fotos_perfil import normalizar_foto_perfil
from .models import Albergue, SolicitudAltaAlbergue
from .serializers import DatosInstitucionSerializer

logger = logging.getLogger(__name__)


class DatosAltaSerializer(DatosInstitucionSerializer):
    foto_perfil = serializers.FileField(write_only=True, required=False)

    class Meta(DatosInstitucionSerializer.Meta):
        fields = (*DatosInstitucionSerializer.Meta.fields, "foto_perfil")

    def validate_foto_perfil(self, archivo):
        return normalizar_foto_perfil(archivo)


class EdicionAltaSerializer(DatosAltaSerializer):
    actualizado_en = serializers.DateTimeField(write_only=True)

    class Meta(DatosAltaSerializer.Meta):
        fields = (*DatosAltaSerializer.Meta.fields, "actualizado_en")


class ConflictoAlta(APIException):
    status_code = status.HTTP_409_CONFLICT


class EsAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user.rol == User.Rol.ADMIN


class AltaSerializer(serializers.ModelSerializer):
    correo = serializers.EmailField(source="solicitante.email", read_only=True)
    tiene_foto = serializers.SerializerMethodField()

    class Meta:
        model = SolicitudAltaAlbergue
        fields = ("id", "correo", "datos", "estado", "motivo", "albergue_id", "revisada_en", "actualizado_en", "tiene_foto")
        read_only_fields = fields

    def get_tiene_foto(self, solicitud):
        return bool(solicitud.foto_perfil)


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

    def post(self, request):
        return self.guardar(request, edicion=False)

    def put(self, request):
        return self.guardar(request, edicion=True)

    def guardar(self, request, *, edicion):
        if request.user.rol != User.Rol.ADOPTANTE:
            raise PermissionDenied()
        clase_formulario = EdicionAltaSerializer if edicion else DatosAltaSerializer
        formulario = clase_formulario(data=request.data)
        storage = SolicitudAltaAlbergue._meta.get_field("foto_perfil").storage
        nueva = None
        try:
            with transaction.atomic():
                usuario, anterior = self.validar_solicitante(request, edicion=edicion)
                formulario.is_valid(raise_exception=True)
                datos = dict(formulario.validated_data)
                if edicion and anterior.actualizado_en != datos.pop("actualizado_en"):
                    raise ConflictoAlta("La solicitud cambió. Consulta el estado actual antes de volver a editar.")
                foto = datos.pop("foto_perfil", None)
                cambios = {
                    "datos": datos, "estado": SolicitudAltaAlbergue.Estado.PENDIENTE,
                    "motivo": "", "revisada_por": None, "revisada_en": None,
                }
                if foto is not None:
                    try:
                        nueva = storage.save(foto.name, foto)
                    except OSError as error:
                        fallo = APIException("No se pudo guardar la foto. Inténtalo de nuevo.")
                        fallo.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
                        raise fallo from error
                    cambios["foto_perfil"] = nueva
                    if anterior and anterior.foto_perfil:
                        transaction.on_commit(partial(storage.delete, anterior.foto_perfil.name), robust=True)
                solicitud, creada = SolicitudAltaAlbergue.objects.update_or_create(
                    solicitante=usuario, defaults=cambios,
                )
                if creada:
                    administradores = User.objects.filter(rol=User.Rol.ADMIN, is_active=True).order_by("pk")
                    for destinatario_id in administradores.values_list("pk", flat=True).iterator():
                        SolicitudEvento.objects.create(
                            tipo=SolicitudEvento.Tipo.ALTA_ALBERGUE_RECIBIDA,
                            solicitud_alta=solicitud,
                            destinatario_id=destinatario_id,
                            visible_adoptante=False,
                        )
        except Exception:
            if nueva:
                try:
                    storage.delete(nueva)
                except OSError:
                    logger.exception("No se pudo retirar la foto de alta sin guardar.")
            raise
        return Response(AltaSerializer(solicitud).data, status=status.HTTP_201_CREATED if creada else status.HTTP_200_OK)

    def validar_solicitante(self, request, *, edicion):
        usuario = User.objects.select_for_update().get(pk=request.user.pk)
        if usuario.rol != User.Rol.ADOPTANTE:
            raise PermissionDenied()
        if not usuario.usuario_spring_id or usuario.is_staff or usuario.is_superuser:
            raise PermissionDenied("Inicia sesión con tu cuenta de Petly para solicitar el alta.")
        if Albergue.objects.filter(usuario=usuario).exists():
            raise ConflictoAlta("Esta cuenta ya tiene un albergue vinculado.")
        solicitud = SolicitudAltaAlbergue.objects.filter(solicitante=usuario).first()
        if edicion:
            if solicitud is None:
                raise Http404
            if solicitud.estado not in (SolicitudAltaAlbergue.Estado.PENDIENTE, SolicitudAltaAlbergue.Estado.RECHAZADA):
                raise ConflictoAlta("La solicitud ya fue aprobada.")
        elif solicitud and solicitud.estado != SolicitudAltaAlbergue.Estado.RECHAZADA:
            raise ConflictoAlta("Ya hay una solicitud para esta cuenta.")
        return usuario, solicitud


class FotoAltaAlbergueView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        solicitudes = SolicitudAltaAlbergue.objects.all()
        if request.user.rol != User.Rol.ADMIN:
            solicitudes = solicitudes.filter(solicitante=request.user)
        solicitud = get_object_or_404(solicitudes, pk=pk)
        if not solicitud.foto_perfil:
            raise Http404
        try:
            archivo = solicitud.foto_perfil.open("rb")
        except FileNotFoundError as error:
            raise Http404 from error
        return FileResponse(archivo, content_type="image/jpeg", headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        })


class AltasAlberguesAdminView(generics.ListAPIView):
    permission_classes = [permissions.IsAuthenticated, EsAdmin]
    serializer_class = AltaSerializer
    queryset = SolicitudAltaAlbergue.objects.select_related("solicitante").order_by("-actualizado_en", "-pk")

    def get_queryset(self):
        solicitudes = super().get_queryset()
        seleccion = self.request.query_params.get("solicitud")
        if seleccion is not None:
            pk = serializers.IntegerField(min_value=1, max_value=2**63 - 1).run_validation(seleccion)
            solicitudes = solicitudes.filter(pk=pk)
        return solicitudes


class AltasPendientesAdminView(APIView):
    permission_classes = [permissions.IsAuthenticated, EsAdmin]

    def get(self, request):
        pendientes = SolicitudAltaAlbergue.objects.filter(estado=SolicitudAltaAlbergue.Estado.PENDIENTE).count()
        return Response({"pendientes": pendientes}, headers={"Cache-Control": "private, no-store"})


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
            solicitud.albergue = Albergue.objects.create(
                usuario=usuario, foto_perfil=solicitud.foto_perfil.name, **solicitud.datos,
            )
            solicitud.foto_perfil = ""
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
        if estado == SolicitudAltaAlbergue.Estado.APROBADA:
            SolicitudEvento.objects.create(
                tipo=SolicitudEvento.Tipo.ALTA_ALBERGUE_APROBADA,
                solicitud_alta=solicitud,
                destinatario=usuario,
            )
        accion = "ALTA_ALBERGUE_APROBADA" if estado == SolicitudAltaAlbergue.Estado.APROBADA else "ALTA_ALBERGUE_RECHAZADA"
        registrar_evento_auditoria(request.user, accion, "SOLICITUD_ALBERGUE", solicitud.pk, solicitud.revisada_en)
        return Response(AltaSerializer(solicitud).data)
