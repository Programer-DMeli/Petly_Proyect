import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from .storage import PrivateContractStorage


class ContratoAdopcion(models.Model):
    """Versión inmutable del documento generado y su estado en el proveedor."""

    class ModoFirma(models.TextChoices):
        PROVEEDOR = "PROVEEDOR", "Proveedor externo"
        CODIGO = "CODIGO", "Código privado Petly"

    class Estado(models.TextChoices):
        BORRADOR = "BORRADOR", "Borrador"
        PENDIENTE_FIRMA = "PENDIENTE_FIRMA", "Pendiente de envío"
        EN_FIRMA = "EN_FIRMA", "En firma"
        FIRMADO = "FIRMADO", "Firmado"
        RECHAZADO = "RECHAZADO", "Rechazado"
        EXPIRADO = "EXPIRADO", "Expirado"
        ERROR = "ERROR", "Error de integración"

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    solicitud = models.OneToOneField(
        "acceso.SolicitudAdopcion",
        on_delete=models.PROTECT,
        related_name="contrato_adopcion",
    )
    estado = models.CharField(max_length=20, choices=Estado.choices, default=Estado.BORRADOR, db_index=True)
    modo_firma = models.CharField(max_length=12, choices=ModoFirma.choices, default=ModoFirma.PROVEEDOR)
    proveedor = models.CharField(max_length=80, blank=True)
    proveedor_documento_id = models.CharField(max_length=160, null=True, blank=True, unique=True)
    url_firma = models.URLField(max_length=1000, blank=True)
    contenido_html = models.TextField()
    contenido_sha256 = models.CharField(max_length=64, db_index=True)
    documento_firmado = models.FileField(
        upload_to="contratos/firmados/", storage=PrivateContractStorage(), null=True, blank=True
    )
    snapshot = models.JSONField(default=dict)
    creado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="contratos_generados",
    )
    generado_en = models.DateTimeField(auto_now_add=True)
    enviado_en = models.DateTimeField(null=True, blank=True)
    firmado_en = models.DateTimeField(null=True, blank=True)
    expira_en = models.DateTimeField(null=True, blank=True)
    error_integracion = models.CharField(max_length=500, blank=True)
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-creado_en"]
        indexes = [models.Index(fields=["estado", "creado_en"])]

    def __str__(self):
        return f"Contrato {self.public_id} · solicitud {self.solicitud_id} · {self.get_estado_display()}"


class CodigoFirmaContrato(models.Model):
    """Código efímero: hash de validación y ciphertext solo para la notificación privada."""

    class RolFirmante(models.TextChoices):
        ADOPTANTE = "ADOPTANTE", "Adoptante"
        ALBERGUE = "ALBERGUE", "Responsable del albergue"

    contrato = models.ForeignKey(ContratoAdopcion, on_delete=models.CASCADE, related_name="codigos_firma")
    firmante = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="codigos_firma_contrato")
    rol_firmante = models.CharField(max_length=12, choices=RolFirmante.choices)
    version_hash = models.CharField(max_length=64)
    codigo_hash = models.CharField(max_length=128)
    codigo_cifrado = models.TextField(blank=True)
    notificacion = models.OneToOneField(
        "acceso.SolicitudEvento", on_delete=models.CASCADE, related_name="codigo_firma_privado",
    )
    vence_en = models.DateTimeField(db_index=True)
    intentos = models.PositiveSmallIntegerField(default=0)
    reenvios = models.PositiveSmallIntegerField(default=0)
    creado_en = models.DateTimeField(auto_now_add=True)
    usado_en = models.DateTimeField(null=True, blank=True)
    invalidado_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-creado_en", "-pk"]
        indexes = [
            models.Index(fields=["contrato", "firmante", "version_hash", "creado_en"], name="firma_code_active_idx"),
        ]


class ConsentimientoFirmaContrato(models.Model):
    """Constancia de aceptación de una versión exacta por una parte."""

    contrato = models.ForeignKey(ContratoAdopcion, on_delete=models.PROTECT, related_name="consentimientos")
    firmante = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="firmas_contrato")
    rol_firmante = models.CharField(max_length=12, choices=CodigoFirmaContrato.RolFirmante.choices)
    version_hash = models.CharField(max_length=64)
    consentido_en = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["consentido_en", "pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["contrato", "version_hash", "rol_firmante"],
                name="firma_contrato_rol_version_unica",
            ),
        ]


class EventoWebhookFirma(models.Model):
    """Recibo idempotente de un evento autenticado enviado por el proveedor."""

    contrato = models.ForeignKey(ContratoAdopcion, on_delete=models.PROTECT, related_name="webhooks")
    proveedor = models.CharField(max_length=80)
    evento_id = models.CharField(max_length=160)
    estado_recibido = models.CharField(max_length=32)
    payload_sha256 = models.CharField(max_length=64)
    recibido_en = models.DateTimeField(auto_now_add=True)
    procesado_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["proveedor", "evento_id"], name="uniq_signature_provider_event")]
        ordering = ["recibido_en"]


class SeguimientoPostAdopcion(models.Model):
    """Visita o llamada programada para una adopción ya entregada (US-36)."""

    class Modalidad(models.TextChoices):
        VISITA = "VISITA", "Visita"
        LLAMADA = "LLAMADA", "Llamada"
        REPORTE = "REPORTE", "Entrega de reporte"

    class Estado(models.TextChoices):
        PROGRAMADO = "PROGRAMADO", "Programado"
        REALIZADO = "REALIZADO", "Realizado"
        CANCELADO = "CANCELADO", "Cancelado"

    solicitud = models.ForeignKey(
        "acceso.SolicitudAdopcion",
        on_delete=models.PROTECT,
        related_name="seguimientos_post_adopcion",
        limit_choices_to={"estado": "ENTREGADA"},
    )
    programado_para = models.DateTimeField(db_index=True)
    modalidad = models.CharField(max_length=10, choices=Modalidad.choices)
    requiere_reporte = models.BooleanField(default=True)
    oculto_adoptante = models.BooleanField(default=False)
    cancelado_en = models.DateTimeField(null=True, blank=True)
    estado = models.CharField(max_length=12, choices=Estado.choices, default=Estado.PROGRAMADO, db_index=True)
    notas = models.CharField(max_length=500, blank=True)
    creado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="seguimientos_post_adopcion_creados",
    )
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["programado_para", "id"]
        indexes = [models.Index(fields=["estado", "programado_para"], name="contratos_se_estado_992825_idx")]

    def clean(self):
        from django.core.exceptions import ValidationError

        super().clean()
        if self.solicitud_id and self.solicitud.estado != "ENTREGADA":
            raise ValidationError({"solicitud": "El seguimiento requiere una adopción entregada."})

    def __str__(self):
        return f"Seguimiento {self.get_modalidad_display()} · solicitud {self.solicitud_id} · {self.programado_para:%Y-%m-%d %H:%M}"


class AlertaIncumplimientoSeguimiento(models.Model):
    """Alerta idempotente para el albergue si vence un reporte postadopción (US-39)."""

    class Estado(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente"
        RESUELTA = "RESUELTA", "Resuelta"

    seguimiento = models.OneToOneField(
        SeguimientoPostAdopcion,
        on_delete=models.PROTECT,
        related_name="alerta_incumplimiento",
    )
    estado = models.CharField(max_length=10, choices=Estado.choices, default=Estado.PENDIENTE, db_index=True)
    generada_en = models.DateTimeField(auto_now_add=True)
    emitida_en = models.DateTimeField(null=True, blank=True)
    resuelta_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-generada_en", "-id"]

    def __str__(self):
        return f"Incumplimiento · seguimiento {self.seguimiento_id} · {self.estado}"


class SolicitudAsesoriaVeterinaria(models.Model):
    """Problema de adaptación comunicado al albergue durante el seguimiento."""

    class Estado(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente"
        EN_ATENCION = "EN_ATENCION", "En atención"
        ATENDIDA = "ATENDIDA", "Atendida"

    seguimiento = models.ForeignKey(
        SeguimientoPostAdopcion, on_delete=models.PROTECT, related_name="asesorias_veterinarias",
    )
    problema = models.CharField(max_length=2000)
    estado = models.CharField(max_length=12, choices=Estado.choices, default=Estado.PENDIENTE)
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-creado_en", "-id"]


class ExpedientePostAdopcion(models.Model):
    """Calificación y cierre formal del expediente de una adopción entregada (US-38)."""

    solicitud = models.OneToOneField(
        "acceso.SolicitudAdopcion",
        on_delete=models.PROTECT,
        related_name="expediente_post_adopcion",
    )
    calificacion_adaptacion = models.PositiveSmallIntegerField()
    observaciones_cierre = models.TextField(blank=True)
    cerrado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="expedientes_post_adopcion_cerrados",
    )
    cerrado_en = models.DateTimeField(default=timezone.now, null=True)

    class Meta:
        ordering = ["-cerrado_en"]
        constraints = [models.CheckConstraint(
            check=models.Q(calificacion_adaptacion__gte=1, calificacion_adaptacion__lte=5),
            name="contratos_exp_calif_1_5",
        )]


class ReporteBienestarPostAdopcion(models.Model):
    """Un reporte del adoptante asociado a una fecha del cronograma (US-37)."""

    class EstadoBienestar(models.TextChoices):
        EXCELENTE = "EXCELENTE", "Excelente"
        BUENO = "BUENO", "Bueno"
        REGULAR = "REGULAR", "Requiere atención"
        PREOCUPANTE = "PREOCUPANTE", "Preocupante"

    seguimiento = models.OneToOneField(
        SeguimientoPostAdopcion,
        on_delete=models.PROTECT,
        related_name="reporte_bienestar",
    )
    estado_bienestar = models.CharField(max_length=12, choices=EstadoBienestar.choices)
    observaciones = models.TextField(max_length=2000, blank=True)
    enviado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-enviado_en"]

    def __str__(self):
        return f"Reporte {self.get_estado_bienestar_display()} · seguimiento {self.seguimiento_id}"


class FotoReporteBienestar(models.Model):
    reporte = models.ForeignKey(
        ReporteBienestarPostAdopcion,
        on_delete=models.CASCADE,
        related_name="fotos",
    )
    archivo = models.ImageField(
        upload_to="seguimientos/reportes/",
        storage=PrivateContractStorage(),
    )
    mime_type = models.CharField(max_length=20, choices=[("image/jpeg", "JPEG"), ("image/png", "PNG")])
    tamaño_bytes = models.PositiveIntegerField()
    subido_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]


def ruta_foto_caso_exito(instance, filename):
    extension = ".jpg" if instance.mime_type == "image/jpeg" else ".png"
    return f"casos-exito/{instance.caso_id}/{uuid.uuid4().hex}{extension}"


class CasoExitoAdopcion(models.Model):
    """Historia enviada por el titular de una adopción para revisión (US-61)."""

    class Estado(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente de revisión"
        APROBADO = "APROBADO", "Aprobado"
        RECHAZADO = "RECHAZADO", "Rechazado"

    solicitud = models.OneToOneField(
        "acceso.SolicitudAdopcion",
        on_delete=models.PROTECT,
        related_name="caso_exito",
    )
    autor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="historias_adopcion",
    )
    historia = models.TextField(max_length=4000)
    estado = models.CharField(max_length=12, choices=Estado.choices, default=Estado.PENDIENTE, db_index=True)
    destacado = models.BooleanField(
        "Destacado",
        default=False,
        help_text="Incluye este caso aprobado en los testimonios públicos del albergue.",
    )
    revisado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="casos_exito_revisados",
    )
    revisado_en = models.DateTimeField(null=True, blank=True)
    motivo_revision = models.CharField(max_length=500, blank=True)
    publicado_en = models.DateTimeField(null=True, blank=True)
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-creado_en", "-id"]

    def __str__(self):
        return f"Caso de éxito · solicitud {self.solicitud_id} · {self.estado}"


class FotoCasoExito(models.Model):
    """Imagen privada que solo se publica cuando se aprueba su historia."""

    caso = models.ForeignKey(CasoExitoAdopcion, on_delete=models.CASCADE, related_name="fotos")
    archivo = models.ImageField(
        upload_to=ruta_foto_caso_exito,
        storage=PrivateContractStorage(),
    )
    mime_type = models.CharField(max_length=20, choices=[("image/jpeg", "JPEG"), ("image/png", "PNG")])
    tamaño_bytes = models.PositiveIntegerField()
    subido_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
