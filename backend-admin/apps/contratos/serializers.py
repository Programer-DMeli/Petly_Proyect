from rest_framework import serializers
import re

from .models import ContratoAdopcion


class ContratoAdopcionSerializer(serializers.ModelSerializer):
    solicitud_id = serializers.IntegerField(read_only=True)
    estado_display = serializers.CharField(source="get_estado_display", read_only=True)
    documento_disponible = serializers.SerializerMethodField()
    version_hash = serializers.CharField(source="contenido_sha256", read_only=True)
    firmas = serializers.SerializerMethodField()

    def get_documento_disponible(self, obj):
        return bool(obj.documento_firmado)

    def get_firmas(self, obj):
        consentimientos = getattr(obj, "_firmas_actuales", None)
        if consentimientos is None:
            consentimientos = obj.consentimientos.filter(version_hash=obj.contenido_sha256).select_related("firmante")
        por_rol = {firma.rol_firmante: firma for firma in consentimientos}
        from .models import CodigoFirmaContrato
        resultado = []
        for rol, etiqueta in ((CodigoFirmaContrato.RolFirmante.ADOPTANTE, "Adoptante"),
                              (CodigoFirmaContrato.RolFirmante.ALBERGUE, "Responsable del albergue")):
            firma = por_rol.get(rol)
            resultado.append({"rol": rol, "parte": etiqueta, "firmado": bool(firma),
                              "firmante": firma.firmante.get_full_name() if firma else "",
                              "consentido_en": firma.consentido_en if firma else None})
        return resultado

    class Meta:
        model = ContratoAdopcion
        fields = [
            "public_id", "solicitud_id", "estado", "estado_display", "proveedor",
            "proveedor_documento_id", "url_firma", "contenido_html", "contenido_sha256",
            "version_hash", "modo_firma", "firmas", "snapshot", "generado_en", "enviado_en", "firmado_en", "expira_en",
            "error_integracion", "actualizado_en", "documento_disponible",
        ]
        read_only_fields = fields


class EventoProveedorSerializer(serializers.Serializer):
    event_id = serializers.CharField(max_length=160)
    document_id = serializers.CharField(max_length=160)
    status = serializers.CharField(max_length=32)
    occurred_at = serializers.DateTimeField(required=False)

    def validate_status(self, value):
        normalized = value.strip().lower()
        allowed = {
            "sent", "pending", "viewed", "in_progress", "signed", "completed",
            "declined", "rejected", "expired",
        }
        if normalized not in allowed:
            raise serializers.ValidationError("Estado de firma no reconocido.")
        return normalized


class SolicitarCodigoFirmaSerializer(serializers.Serializer):
    version_hash = serializers.RegexField(re.compile(r"^[a-f0-9]{64}$"))
    reenviar = serializers.BooleanField(required=False, default=False)


class ConfirmarCodigoFirmaSerializer(serializers.Serializer):
    version_hash = serializers.RegexField(re.compile(r"^[a-f0-9]{64}$"))
    codigo = serializers.RegexField(re.compile(r"^\d{6}$"), trim_whitespace=True)
    acepta = serializers.BooleanField()
