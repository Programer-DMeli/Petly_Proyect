"""Modelos de albergues (US-46)."""
from django.db import models
from django.conf import settings
from .fotos_perfil import AlmacenamientoFotoAlbergue


class Albergue(models.Model):
    """Perfil e información institucional del albergue."""

    nombre = models.CharField("Nombre", max_length=150)
    descripcion = models.TextField("Descripción", blank=True)
    foto_url = models.URLField("URL de la foto", max_length=500, blank=True)
    foto_perfil = models.ImageField("Foto del perfil", storage=AlmacenamientoFotoAlbergue, blank=True)
    direccion = models.CharField("Dirección", max_length=255)
    telefono = models.CharField("Teléfono", max_length=20, blank=True)
    email = models.EmailField("Email de contacto", blank=True)
    sitio_web = models.URLField("Sitio web", blank=True)

    # Capacidad y operación
    capacidad_maxima = models.PositiveIntegerField("Capacidad máxima", default=0)
    horario_atencion = models.CharField("Horario de atención", max_length=100, blank=True)

    # Responsable
    responsable_nombre = models.CharField("Nombre del responsable", max_length=150, blank=True)
    responsable_telefono = models.CharField("Teléfono del responsable", max_length=20, blank=True)
    responsable_email = models.EmailField("Email del responsable", blank=True)

    # Relación con usuario dueño (para permisos)
    usuario = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="albergue",
        verbose_name="Usuario propietario",
        db_column="propietario_django_id",
    )

    # Auditoría
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)
    activo = models.BooleanField(default=True)

    class Meta:
        db_table = "albergues"
        verbose_name = "Albergue"
        verbose_name_plural = "Albergues"
        ordering = ["nombre"]

    def __str__(self):
        return self.nombre


class SolicitudAltaAlbergue(models.Model):
    class Estado(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente de revisión"
        APROBADA = "APROBADA", "Aprobada"
        RECHAZADA = "RECHAZADA", "Rechazada"

    solicitante = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    datos = models.JSONField()
    foto_perfil = models.ImageField("Foto del albergue", storage=AlmacenamientoFotoAlbergue, blank=True)
    estado = models.CharField(max_length=12, choices=Estado.choices, default=Estado.PENDIENTE)
    motivo = models.CharField(max_length=500, blank=True)
    albergue = models.OneToOneField(Albergue, null=True, blank=True, on_delete=models.SET_NULL)
    revisada_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="altas_albergue_revisadas",
    )
    revisada_en = models.DateTimeField(null=True, blank=True)
    actualizado_en = models.DateTimeField(auto_now=True)


class Infraestructura(models.Model):
    """Infraestructura y áreas físicas del albergue."""

    class TipoArea(models.TextChoices):
        RECEPCION = "RECEPCION", "Recepción"
        OFICINA = "OFICINA", "Oficina administrativa"
        ZONA_CUARENTENA = "ZONA_CUARENTENA", "Zona de cuarentena"
        ZONA_CACHORROS = "ZONA_CACHORROS", "Zona de cachorros"
        ZONA_ADULTOS = "ZONA_ADULTOS", "Zona de adultos"
        ZONA_GATOS = "ZONA_GATOS", "Zona de gatos"
        ENFERMERIA = "ENFERMERIA", "Enfermería / Veterinaria"
        QUIROFANO = "QUIROFANO", "Quirófano"
        ALMACEN = "ALMACEN", "Almacén de insumos"
        PATIO = "PATIO", "Patio / Área de recreación"
        BAÑOS = "BAÑOS", "Baños / Lavaderos"
        OTRO = "OTRO", "Otro"

    albergue = models.ForeignKey(
        Albergue,
        on_delete=models.CASCADE,
        related_name="infraestructura",
        verbose_name="Albergue",
    )
    tipo = models.CharField("Tipo de área", max_length=20, choices=TipoArea.choices)
    nombre = models.CharField("Nombre / Identificador", max_length=100)
    descripcion = models.TextField("Descripción", blank=True)
    metros_cuadrados = models.DecimalField(
        "Metros cuadrados", max_digits=8, decimal_places=2, null=True, blank=True
    )
    capacidad = models.PositiveIntegerField("Capacidad (animales)", null=True, blank=True)
    equipamiento = models.TextField("Equipamiento / Observaciones", blank=True)
    activo = models.BooleanField(default=True)
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Infraestructura"
        verbose_name_plural = "Infraestructura"
        ordering = ["albergue", "tipo", "nombre"]
        unique_together = ["albergue", "tipo", "nombre"]

    def __str__(self):
        return f"{self.albergue.nombre} - {self.get_tipo_display()}: {self.nombre}"


class CategoriaChatbot(models.TextChoices):
    GENERAL = "GENERAL", "General"
    ADOPCION = "ADOPCION", "Proceso de adopción"
    SOLICITUDES = "SOLICITUDES", "Solicitudes"
    CUESTIONARIO = "CUESTIONARIO", "Cuestionario y compatibilidad"
    CUIDADOS = "CUIDADOS", "Cuidados"


class RespuestaAutomaticaChatbot(models.Model):
    """Respuesta pública reutilizable, propiedad de un único albergue (US-33)."""

    albergue = models.ForeignKey(Albergue, on_delete=models.CASCADE, related_name="respuestas_chatbot")
    pregunta_clave = models.CharField(max_length=180)
    categoria = models.CharField(max_length=16, choices=CategoriaChatbot.choices, default=CategoriaChatbot.GENERAL)
    disparadores = models.JSONField(default=list, blank=True)
    respuesta = models.CharField(max_length=1200)
    activa = models.BooleanField(default=True)
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["pregunta_clave", "id"]
        constraints = [models.UniqueConstraint(
            fields=["albergue", "pregunta_clave"],
            name="albergue_chatbot_pregunta_unica",
        )]

    def __str__(self):
        return f"{self.albergue.nombre} · {self.pregunta_clave}"


class MetricaRespuestaChatbot(models.Model):
    """Conteo diario agregado; no conserva la consulta ni la identidad del adoptante."""

    albergue = models.ForeignKey(
        Albergue,
        on_delete=models.CASCADE,
        related_name="metricas_respuestas_chatbot",
    )
    pregunta_clave = models.CharField(max_length=180)
    categoria = models.CharField(max_length=16, choices=CategoriaChatbot.choices, default=CategoriaChatbot.GENERAL)
    fecha = models.DateField()
    consultas = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["-fecha", "pregunta_clave"]
        constraints = [models.UniqueConstraint(
            fields=["albergue", "pregunta_clave", "categoria", "fecha"],
            name="albergue_chat_metric_cat_dia",
        )]
        indexes = [models.Index(fields=["albergue", "fecha"], name="albergue_chat_metric_dia_idx")]

    def __str__(self):
        return f"{self.albergue.nombre} · {self.pregunta_clave} · {self.fecha}"


class EventoAdopcion(models.Model):
    albergue = models.ForeignKey(Albergue, on_delete=models.CASCADE, related_name="eventos_adopcion")
    titulo = models.CharField(max_length=150)
    descripcion = models.TextField(max_length=3000)
    inicio = models.DateTimeField()
    fin = models.DateTimeField()
    ubicacion = models.CharField(max_length=255)
    contacto_publico = models.CharField(max_length=150)
    cancelado = models.BooleanField(default=False)
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["inicio", "id"]
        constraints = [models.CheckConstraint(check=models.Q(fin__gt=models.F("inicio")), name="evento_fin_posterior_inicio")]


class NecesidadAlbergue(models.Model):
    class Estado(models.TextChoices):
        ABIERTA = "ABIERTA", "Abierta"
        CUBIERTA = "CUBIERTA", "Cubierta"

    albergue = models.ForeignKey(Albergue, on_delete=models.CASCADE, related_name="necesidades")
    titulo = models.CharField(max_length=150)
    descripcion = models.TextField(max_length=2000, blank=True)
    cantidad_objetivo = models.DecimalField(max_digits=10, decimal_places=2)
    unidad = models.CharField(max_length=40)
    estado = models.CharField(max_length=10, choices=Estado.choices, default=Estado.ABIERTA)
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["estado", "titulo", "id"]
        constraints = [
            models.CheckConstraint(check=models.Q(cantidad_objetivo__gt=0), name="necesidad_cantidad_positiva"),
        ]


class DonacionAlbergue(models.Model):
    class Tipo(models.TextChoices):
        DINERO = "DINERO", "Dinero"
        INSUMO = "INSUMO", "Insumo"
        SERVICIO = "SERVICIO", "Servicio"
        OTRO = "OTRO", "Otro"

    albergue = models.ForeignKey(Albergue, on_delete=models.CASCADE, related_name="donaciones")
    necesidad = models.ForeignKey(
        NecesidadAlbergue, on_delete=models.SET_NULL, null=True, blank=True, related_name="donaciones"
    )
    tipo = models.CharField(max_length=10, choices=Tipo.choices)
    descripcion = models.CharField(max_length=200)
    cantidad = models.DecimalField(max_digits=10, decimal_places=2)
    unidad = models.CharField(max_length=40)
    fecha = models.DateField()
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-fecha", "-id"]
        constraints = [
            models.CheckConstraint(check=models.Q(cantidad__gt=0), name="donacion_cantidad_positiva"),
        ]
