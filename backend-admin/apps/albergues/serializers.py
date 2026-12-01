"""Serializadores de albergues (US-46)."""
import logging
from pathlib import PurePosixPath

from django.db import OperationalError, connection
from django.urls import reverse
from rest_framework import serializers
from rest_framework.exceptions import APIException

from .fotos_perfil import normalizar_foto_perfil
from .models import Albergue, Infraestructura

logger = logging.getLogger(__name__)


class VerificacionPropietarioNoDisponible(APIException):
    status_code = 503
    default_detail = "No se pudo verificar la cuenta propietaria. Inténtalo de nuevo."


def consultar_cuentas_albergue(uid=None):
    # Django y Spring comparten la tabla de cuentas.
    consulta = "SELECT id, correo FROM usuarios WHERE rol = %s AND cuenta_eliminada = FALSE"
    parametros = ["ALBERGUE"]
    if uid is not None:
        consulta += " AND id = %s"
        parametros.append(uid)
    try:
        with connection.cursor() as cursor:
            cursor.execute(consulta + " ORDER BY id", parametros)
            return cursor.fetchall()
    except OperationalError as error:
        if not error.args or error.args[0] not in (2002, 2003, 2006, 2013):
            raise
        logger.warning("No se pudo consultar la cuenta propietaria (MariaDB %s).", error.args[0])
        raise VerificacionPropietarioNoDisponible() from error


class InfraestructuraSerializer(serializers.ModelSerializer):
    """Serializador para infraestructura del albergue."""

    tipo_display = serializers.CharField(source="get_tipo_display", read_only=True)

    class Meta:
        model = Infraestructura
        fields = [
            "id",
            "tipo",
            "tipo_display",
            "nombre",
            "descripcion",
            "metros_cuadrados",
            "capacidad",
            "equipamiento",
            "activo",
            "creado_en",
            "actualizado_en",
        ]
        read_only_fields = ["id", "creado_en", "actualizado_en", "tipo_display"]


class FotoPerfilSerializer(serializers.ModelSerializer):
    foto_perfil_url = serializers.SerializerMethodField()

    def get_foto_perfil_url(self, albergue):
        if not albergue.foto_perfil:
            return None
        ruta = reverse("albergue-foto-perfil", args=[albergue.pk])
        return f"{ruta}?v={PurePosixPath(albergue.foto_perfil.name).stem}"


class AlbergueSerializer(FotoPerfilSerializer):
    """Serializador para el perfil del albergue."""

    infraestructura = InfraestructuraSerializer(many=True, read_only=True)
    usuario_id = serializers.IntegerField(source="usuario.id", read_only=True)
    usuario_username = serializers.CharField(source="usuario.username", read_only=True)
    propietario_spring_id = serializers.IntegerField(source="usuario.usuario_spring_id", read_only=True)
    propietario_correo = serializers.CharField(source="usuario.email", read_only=True)

    class Meta:
        model = Albergue
        fields = [
            "id",
            "nombre",
            "descripcion",
            "direccion",
            "foto_url",
            "foto_perfil_url",
            "telefono",
            "email",
            "sitio_web",
            "capacidad_maxima",
            "horario_atencion",
            "responsable_nombre",
            "responsable_telefono",
            "responsable_email",
            "usuario_id",
            "usuario_username",
            "propietario_spring_id",
            "propietario_correo",
            "activo",
            "creado_en",
            "actualizado_en",
            "infraestructura",
        ]
        read_only_fields = [
            "id",
            "usuario_id",
            "usuario_username",
            "propietario_spring_id",
            "propietario_correo",
            "creado_en",
            "actualizado_en",
            "infraestructura",
        ]


class AlberguePublicoSerializer(FotoPerfilSerializer):
    """Información institucional aprobada para el perfil público del albergue."""

    class Meta:
        model = Albergue
        fields = [
            "id",
            "nombre",
            "descripcion",
            "direccion",
            "foto_url",
            "foto_perfil_url",
            "telefono",
            "email",
            "sitio_web",
            "capacidad_maxima",
            "horario_atencion",
        ]
        read_only_fields = fields


class OptionalBooleanField(serializers.BooleanField):
    default_empty_html = serializers.empty


class DatosInstitucionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Albergue
        fields = (
            "nombre", "descripcion", "direccion", "foto_url", "telefono", "email", "sitio_web",
            "capacidad_maxima", "horario_atencion", "responsable_nombre", "responsable_telefono", "responsable_email",
        )

    def validate_foto_url(self, value):
        if value and not value.lower().startswith(("https://", "http://")):
            raise serializers.ValidationError("Ingresa una URL HTTP o HTTPS.")
        return value


class AlbergueCreateUpdateSerializer(DatosInstitucionSerializer):
    """Serializador para crear/actualizar albergue (sin campos de solo lectura)."""

    propietario_spring_id = serializers.IntegerField(min_value=1, write_only=True, required=False)
    activo = OptionalBooleanField(required=False)
    foto_perfil = serializers.FileField(write_only=True, required=False)

    def validate_foto_perfil(self, archivo):
        return normalizar_foto_perfil(archivo)

    def validate(self, attrs):
        request = self.context['request']
        admin = request.user.rol == 'ADMIN'
        if not admin and ('propietario_spring_id' in attrs or 'activo' in attrs):
            raise serializers.ValidationError({'propietario_spring_id':'Solo ADMIN asigna propietarios o cambia la activación.'})
        if admin and self.instance is None and 'propietario_spring_id' not in attrs:
            raise serializers.ValidationError({'propietario_spring_id':'Selecciona una cuenta ALBERGUE.'})
        if 'propietario_spring_id' in attrs:
            uid = attrs.pop('propietario_spring_id')
            if self.instance and self.instance.usuario.usuario_spring_id != uid:
                raise serializers.ValidationError({'propietario_spring_id':'El propietario no se transfiere desde este formulario.'})
            cuentas = consultar_cuentas_albergue(uid)
            if not cuentas:
                raise serializers.ValidationError({'propietario_spring_id': 'La cuenta no tiene rol ALBERGUE.'})
            _, correo = cuentas[0]
            from django.contrib.auth import get_user_model
            User = get_user_model()
            owner = User.objects.filter(usuario_spring_id=uid).first()
            if owner is not None and (owner.is_staff or owner.is_superuser):
                raise serializers.ValidationError({'propietario_spring_id':'No vincules una cuenta técnica.'})
            if owner is not None:
                existing = Albergue.objects.filter(usuario=owner)
                if self.instance: existing = existing.exclude(pk=self.instance.pk)
                if existing.exists():
                    raise serializers.ValidationError({'propietario_spring_id':'Esta cuenta ya tiene un albergue.'})
            self.owner_identity = {'id': uid, 'correo': correo}
        return attrs

    def _owner(self):
        from django.contrib.auth import get_user_model
        identity = self.owner_identity
        owner, _ = get_user_model().objects.get_or_create(usuario_spring_id=identity['id'], defaults={
            'username':'spring_'+str(identity['id']), 'email':identity['correo'], 'rol':'ALBERGUE'})
        owner.email = identity['correo']; owner.rol = 'ALBERGUE'; owner.set_unusable_password()
        owner.save(update_fields=['email','rol','password'])
        return owner

    def create(self, validated_data):
        if hasattr(self, 'owner_identity'): validated_data['usuario'] = self._owner()
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if hasattr(self, 'owner_identity'):
            owner = self._owner()
            if owner.pk != instance.usuario_id:
                raise serializers.ValidationError({'propietario_spring_id':'El propietario no se transfiere desde este formulario.'})
        return super().update(instance, validated_data)

    class Meta(DatosInstitucionSerializer.Meta):
        fields = ("propietario_spring_id", "activo", *DatosInstitucionSerializer.Meta.fields, "foto_perfil")


class InfraestructuraCreateUpdateSerializer(serializers.ModelSerializer):
    def validate_metros_cuadrados(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError("No puede ser negativo.")
        return value

    """Serializador para crear/actualizar infraestructura."""

    class Meta:
        model = Infraestructura
        fields = [
            "tipo",
            "nombre",
            "descripcion",
            "metros_cuadrados",
            "capacidad",
            "equipamiento",
            "activo",
        ]
