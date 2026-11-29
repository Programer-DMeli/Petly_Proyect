import re

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from config.parametros_sistema import obtener_limite_imagen_bytes

from .models import User, VerificacionKyc


ESTADOS_KYC_TERMINALES = {
    VerificacionKyc.Estado.VERIFICADO,
    VerificacionKyc.Estado.APROBADO_MANUAL,
    VerificacionKyc.Estado.RECHAZADO_MANUAL,
}
ESTADOS_KYC_BLOQUEADOS = ESTADOS_KYC_TERMINALES | {VerificacionKyc.Estado.PENDIENTE_REVISION}


class VerificacionKycSerializer(serializers.ModelSerializer):
    documento_anverso = serializers.ImageField(write_only=True, required=False)
    documento_reverso = serializers.ImageField(write_only=True, required=False)
    tiene_anverso = serializers.BooleanField(source="documento_anverso", read_only=True)
    tiene_reverso = serializers.BooleanField(source="documento_reverso", read_only=True)

    class Meta:
        model = VerificacionKyc
        fields = [
            "id", "dni", "nombres", "apellidos", "estado", "coincide",
            "fecha_emision", "codigo_ubigeo", "tiene_anverso", "tiene_reverso",
            "proveedor", "referencia_reniec", "fecha_consulta", "error_servicio",
            "ultimo_intento_en",
            "motivo_revision", "fecha_revision", "revisado_por",
            "documento_anverso", "documento_reverso", "creado_en", "actualizado_en",
        ]
        read_only_fields = [
            "id", "estado", "coincide", "proveedor", "referencia_reniec",
            "fecha_consulta", "error_servicio", "creado_en", "actualizado_en",
            "ultimo_intento_en",
            "motivo_revision", "fecha_revision", "revisado_por",
        ]

    def validate_dni(self, value):
        value = value.strip()
        if len(value) != 8 or not value.isascii() or not value.isdigit():
            raise serializers.ValidationError("El DNI debe contener exactamente ocho dígitos.")
        return value

    def validate_fecha_emision(self, value):
        if value and value > timezone.localdate():
            raise ValidationError("La fecha de emisión no puede ser futura.")
        return value

    def validate_codigo_ubigeo(self, value):
        if value and not re.fullmatch(r"[0-9]{6}(?:[0-9]{3})?", value):
            raise ValidationError("El código de ubigeo debe tener 6 o 9 dígitos.")
        return value

    def validate(self, attrs):
        campos_documentos = ("documento_anverso", "documento_reverso")
        campos_dni = ("fecha_emision", "codigo_ubigeo")
        # El cliente Android existente todavía envía ambos archivos.
        if any(field in attrs for field in campos_documentos):
            if any(field in attrs for field in campos_dni):
                raise ValidationError("Envía los datos del DNI o los documentos del formato anterior.")
            limite_imagen = obtener_limite_imagen_bytes()
            errores = {}
            for field in campos_documentos:
                document = attrs.get(field)
                if not document:
                    errores[field] = "Este archivo es obligatorio."
                elif document.size > limite_imagen:
                    errores[field] = f"La imagen no debe superar {limite_imagen // (1024 * 1024)} MB, según la configuración global."
            if errores:
                raise ValidationError(errores)
            attrs.update(fecha_emision=None, codigo_ubigeo=None)
        else:
            faltantes = {field: "Este campo es obligatorio." for field in campos_dni if not attrs.get(field)}
            if faltantes:
                raise ValidationError(faltantes)
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        adoptante = validated_data.pop("adoptante")
        User.objects.select_for_update().only("id").get(pk=adoptante.pk)
        previous = VerificacionKyc.objects.select_for_update().filter(adoptante=adoptante).first()
        if previous and previous.estado in ESTADOS_KYC_BLOQUEADOS:
            raise ValidationError({"detail": "La verificación está resuelta o pendiente de revisión y no puede reemplazarse."})

        old_files = []
        if previous:
            for field in ("documento_anverso", "documento_reverso"):
                old_file = getattr(previous, field)
                if field in validated_data and old_file:
                    old_files.append((old_file.storage, old_file.name))
            for key, value in validated_data.items():
                setattr(previous, key, value)
            previous.estado = VerificacionKyc.Estado.PENDIENTE
            previous.coincide = None
            previous.proveedor = ""
            previous.referencia_reniec = ""
            previous.fecha_consulta = None
            previous.ultimo_intento_en = None
            previous.error_servicio = ""
            previous.save()
            instance = previous
        else:
            instance = VerificacionKyc.objects.create(adoptante=adoptante, **validated_data)

        for storage, name in old_files:
            transaction.on_commit(lambda storage=storage, name=name: storage.delete(name), robust=True)
        return instance
