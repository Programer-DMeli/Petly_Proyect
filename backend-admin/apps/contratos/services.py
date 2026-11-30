"""Casos de uso transaccionales para generar y enviar contratos (US-09)."""
import hashlib
import uuid
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.template.loader import render_to_string
from django.utils import timezone

from apps.acceso.models import SolicitudAdopcion, SolicitudEvento, VerificacionKyc
from .models import ContratoAdopcion, EventoWebhookFirma
from .providers import ErrorProveedorFirma, obtener_adaptador_firma, obtener_callback_firma


class TerminosContratoNoConfigurados(Exception):
    pass


def _datos_titular(solicitud):
    cuenta = solicitud.adoptante
    ficha = solicitud.postulante
    verificacion = None
    if cuenta:
        verificacion = VerificacionKyc.objects.select_for_update().filter(adoptante=cuenta).first()

    if verificacion:
        if verificacion.estado not in (VerificacionKyc.Estado.VERIFICADO, VerificacionKyc.Estado.APROBADO_MANUAL):
            raise ValidationError("La verificación de identidad vinculada a la cuenta adoptante aún no está aprobada.")
        nombres = verificacion.nombres.strip()
        apellidos = verificacion.apellidos.strip()
        if not nombres or not apellidos:
            raise ValidationError("Faltan los nombres o apellidos del titular en la verificación de identidad (KYC).")
        nombre = f"{nombres} {apellidos}"
        documento = verificacion.dni.strip()
        correo = cuenta.email.strip()
    elif ficha and (not cuenta or not cuenta.usuario_spring_id):
        # Compatibilidad histórica: solicitudes antiguas aún ligadas a una ficha
        # de postulante pueden usar esos datos cuando no hay una cuenta federada.
        nombre = ficha.nombre_completo.strip()
        documento = ficha.documento_numero.strip()
        correo = ((cuenta.email if cuenta else "") or ficha.email).strip()
    elif cuenta:
        raise ValidationError(
            "No encontramos una verificación aprobada vinculada a la cuenta adoptante de esta solicitud. "
            "Comprueba que el adoptante del caso sea la misma cuenta que completó la verificación."
        )
    else:
        raise ValidationError("La solicitud no tiene un titular vinculado ni una ficha de postulante.")

    if not documento:
        raise ValidationError("Falta el número de documento de identidad del titular.")
    if not nombre:
        raise ValidationError("Falta el nombre completo del titular.")
    if not correo:
        raise ValidationError("Falta el correo electrónico del titular para la firma.")
    return nombre, documento, correo


def _renderizar_contrato(snapshot):
    return render_to_string("contratos/adopcion.html", {
        "contrato_numero": snapshot["contratoNumero"],
        "adoptante_nombre": snapshot["adoptanteNombre"],
        "adoptante_documento": snapshot["adoptanteDocumento"],
        "albergue_nombre": snapshot["albergueNombre"],
        "albergue_responsable": snapshot["albergueResponsable"],
        "mascota_nombre": snapshot["mascotaNombre"],
        "mascota_especie": snapshot["mascotaEspecie"],
        "mascota_codigo": snapshot["mascotaCodigo"],
        "terminos": snapshot.get("terminos", ""),
        "terminos_version": snapshot.get("terminosVersion", ""),
        "terminos_aprobados_por": snapshot.get("terminosAprobadosPor", ""),
        "generado_en": snapshot["generadoEn"],
    })


@transaction.atomic
def crear_borrador(solicitud_id, actor, modo_firma=ContratoAdopcion.ModoFirma.PROVEEDOR):
    solicitud = SolicitudAdopcion.objects.select_for_update().select_related(
        "postulante", "mascota", "albergue", "albergue__usuario", "adoptante"
    ).get(pk=solicitud_id)
    if solicitud.estado != SolicitudAdopcion.Estado.APROBADA:
        raise ValidationError("Solo se genera contrato para una solicitud aprobada.")
    if modo_firma == ContratoAdopcion.ModoFirma.CODIGO:
        if solicitud.estado_revision_veterinaria != SolicitudAdopcion.RevisionVeterinaria.APTA:
            raise ValidationError("Aprueba la revisión veterinaria antes de generar el contrato.")
        if not solicitud.fecha_recojo_programado:
            raise ValidationError("Programa el recojo antes de generar el contrato.")
        if not solicitud.adoptante_id:
            raise ValidationError("La solicitud necesita una cuenta adoptante para enviarle su código privado.")

    existente = ContratoAdopcion.objects.filter(solicitud=solicitud).first()
    if existente:
        return existente, False

    adoptante_nombre, adoptante_documento, adoptante_correo = _datos_titular(solicitud)
    albergue = solicitud.albergue
    contrato_numero = f"PETLY-{solicitud.pk}-{uuid.uuid4().hex[:8].upper()}"
    terminos = settings.ADOPTION_CONTRACT_TERMS.strip()
    snapshot = {
        "contratoNumero": contrato_numero,
        "solicitudId": solicitud.pk,
        "adoptanteNombre": adoptante_nombre,
        "adoptanteDocumento": adoptante_documento,
        "adoptanteCorreo": adoptante_correo,
        "albergueNombre": albergue.nombre,
        "albergueResponsable": albergue.responsable_nombre or albergue.nombre,
        "albergueCorreo": albergue.responsable_email or albergue.email or albergue.usuario.email,
        "mascotaNombre": solicitud.mascota.nombre,
        "mascotaEspecie": solicitud.mascota.get_especie_display(),
        "mascotaCodigo": solicitud.mascota.codigo,
        "terminos": terminos,
        "terminosVersion": settings.ADOPTION_CONTRACT_TERMS_VERSION.strip(),
        "terminosAprobadosPor": settings.ADOPTION_CONTRACT_TERMS_APPROVED_BY.strip(),
        "generadoEn": timezone.now().isoformat(),
    }
    contenido = _renderizar_contrato(snapshot)
    contrato = ContratoAdopcion.objects.create(
        solicitud=solicitud,
        contenido_html=contenido,
        contenido_sha256=hashlib.sha256(contenido.encode("utf-8")).hexdigest(),
        snapshot=snapshot,
        creado_por=actor,
        modo_firma=modo_firma,
    )
    SolicitudEvento.objects.create(
        solicitud=solicitud,
        tipo=SolicitudEvento.Tipo.CONTRATO_GENERADO,
        estado_nuevo=solicitud.estado,
        descripcion=f"Se generó el borrador {contrato_numero}.",
        actor=actor,
    )
    return contrato, True


def validar_terminos_firma_codigo():
    if not settings.ADOPTION_CONTRACT_TERMS.strip():
        raise TerminosContratoNoConfigurados("Configura los términos del contrato antes de solicitar firmas.")
    if not settings.ADOPTION_CONTRACT_TERMS_VERSION.strip():
        raise TerminosContratoNoConfigurados("Configura la versión de los términos antes de solicitar firmas.")
    if not settings.ADOPTION_CONTRACT_TERMS_APPROVED_BY.strip() or not settings.ADOPTION_CONTRACT_TERMS_APPROVED:
        raise TerminosContratoNoConfigurados("Registra quién aprobó los términos y confirma su revisión antes de solicitar firmas.")


@transaction.atomic
def sincronizar_version_codigo(contrato_id):
    """Fija el texto de términos actual e invalida códigos si cambia la versión."""
    contrato = ContratoAdopcion.objects.select_for_update().get(pk=contrato_id)
    if contrato.modo_firma != ContratoAdopcion.ModoFirma.CODIGO:
        return contrato
    validar_terminos_firma_codigo()
    if contrato.estado == ContratoAdopcion.Estado.FIRMADO:
        return contrato
    snapshot = dict(contrato.snapshot)
    snapshot.update({
        "terminos": settings.ADOPTION_CONTRACT_TERMS.strip(),
        "terminosVersion": settings.ADOPTION_CONTRACT_TERMS_VERSION.strip(),
        "terminosAprobadosPor": settings.ADOPTION_CONTRACT_TERMS_APPROVED_BY.strip(),
    })
    contenido = _renderizar_contrato(snapshot)
    nuevo_hash = hashlib.sha256(contenido.encode("utf-8")).hexdigest()
    if nuevo_hash == contrato.contenido_sha256:
        return contrato
    from .models import CodigoFirmaContrato
    ahora = timezone.now()
    avisos = CodigoFirmaContrato.objects.filter(
        contrato=contrato, usado_en__isnull=True, invalidado_en__isnull=True,
    )
    for codigo in avisos:
        codigo.codigo_cifrado = ""
        codigo.invalidado_en = ahora
        codigo.save(update_fields=["codigo_cifrado", "invalidado_en"])
        SolicitudEvento.objects.filter(pk=codigo.notificacion_id).update(descripcion="")
    contrato.snapshot = snapshot
    contrato.contenido_html = contenido
    contrato.contenido_sha256 = nuevo_hash
    contrato.estado = ContratoAdopcion.Estado.BORRADOR
    contrato.save(update_fields=["snapshot", "contenido_html", "contenido_sha256", "estado", "actualizado_en"])
    return contrato


def enviar_a_firma(contrato_id):
    """Llama al proveedor fuera de la transacción y usa clave idempotente estable."""
    terminos_configurados = settings.ADOPTION_CONTRACT_TERMS.strip()
    terminos_version = settings.ADOPTION_CONTRACT_TERMS_VERSION.strip()
    terminos_aprobador = settings.ADOPTION_CONTRACT_TERMS_APPROVED_BY.strip()
    if not terminos_configurados or not terminos_version or not terminos_aprobador or not settings.ADOPTION_CONTRACT_TERMS_APPROVED:
        raise TerminosContratoNoConfigurados(
            "Configura los términos, su versión y aprobador, y marca su aprobación antes de solicitar firmas."
        )
    callback_url = obtener_callback_firma()
    with transaction.atomic():
        contrato = ContratoAdopcion.objects.select_for_update().select_related(
            "solicitud__adoptante", "solicitud__postulante", "solicitud__albergue__usuario"
        ).get(pk=contrato_id)
        if contrato.estado in (ContratoAdopcion.Estado.EN_FIRMA, ContratoAdopcion.Estado.FIRMADO):
            return contrato
        if contrato.estado in (ContratoAdopcion.Estado.RECHAZADO, ContratoAdopcion.Estado.EXPIRADO):
            raise ValidationError("El contrato terminó en el proveedor y no admite reenvío.")
        if (
            contrato.snapshot.get("terminos") != terminos_configurados
            or contrato.snapshot.get("terminosVersion") != terminos_version
            or contrato.snapshot.get("terminosAprobadosPor") != terminos_aprobador
        ):
            hash_anterior = contrato.contenido_sha256
            contrato.snapshot["terminos"] = terminos_configurados
            contrato.snapshot["terminosVersion"] = terminos_version
            contrato.snapshot["terminosAprobadosPor"] = terminos_aprobador
            contrato.contenido_html = _renderizar_contrato(contrato.snapshot)
            contrato.contenido_sha256 = hashlib.sha256(contrato.contenido_html.encode("utf-8")).hexdigest()
            contenido_actualizado = hash_anterior != contrato.contenido_sha256
        else:
            contenido_actualizado = False
        contrato.estado = ContratoAdopcion.Estado.PENDIENTE_FIRMA
        contrato.error_integracion = ""
        contrato.save(update_fields=[
            "snapshot", "contenido_html", "contenido_sha256", "estado",
            "error_integracion", "actualizado_en",
        ])
        if contenido_actualizado:
            SolicitudEvento.objects.create(
                solicitud=contrato.solicitud,
                tipo=SolicitudEvento.Tipo.CONTRATO_GENERADO,
                estado_nuevo=contrato.solicitud.estado,
                descripcion=f"Se completó el borrador del contrato {contrato.snapshot['contratoNumero']}.",
                actor=contrato.creado_por,
            )

    try:
        resultado = obtener_adaptador_firma().enviar(contrato, callback_url)
        if not isinstance(resultado, dict) or not resultado.get("id"):
            raise ErrorProveedorFirma("El adaptador devolvió una respuesta sin identificador de documento.")
    except Exception as exc:
        mensaje_seguro = str(exc)[:500] if isinstance(exc, ErrorProveedorFirma) else "Error inesperado del adaptador de firma."
        ContratoAdopcion.objects.filter(pk=contrato_id).exclude(
            estado=ContratoAdopcion.Estado.FIRMADO
        ).update(estado=ContratoAdopcion.Estado.ERROR, error_integracion=mensaje_seguro)
        if isinstance(exc, ErrorProveedorFirma):
            raise
        raise ErrorProveedorFirma("El adaptador de firma produjo un error inesperado.") from exc

    with transaction.atomic():
        contrato = ContratoAdopcion.objects.select_for_update().get(pk=contrato_id)
        contrato.proveedor = settings.CONTRACT_SIGNATURE_PROVIDER
        contrato.proveedor_documento_id = resultado["id"]
        contrato.url_firma = resultado["url"]
        contrato.enviado_en = contrato.enviado_en or timezone.now()
        contrato.error_integracion = ""
        if contrato.estado != ContratoAdopcion.Estado.FIRMADO:
            contrato.estado = ContratoAdopcion.Estado.EN_FIRMA
        contrato.save(update_fields=[
            "proveedor", "proveedor_documento_id", "url_firma", "enviado_en",
            "error_integracion", "estado", "actualizado_en",
        ])
        SolicitudEvento.objects.get_or_create(
            solicitud=contrato.solicitud,
            tipo=SolicitudEvento.Tipo.CONTRATO_ENVIADO,
            defaults={
                "estado_nuevo": contrato.solicitud.estado,
                "descripcion": "Contrato enviado al proveedor de firma.",
                "actor": contrato.creado_por,
            },
        )
        return contrato


@transaction.atomic
def procesar_evento_proveedor(*, provider, event_id, document_id, status, payload_sha256, occurred_at=None):
    contrato = ContratoAdopcion.objects.select_for_update().filter(
        proveedor_documento_id=document_id,
        proveedor=provider,
    ).select_related("solicitud").first()
    if contrato is None:
        raise ContratoAdopcion.DoesNotExist

    webhook, creado = EventoWebhookFirma.objects.get_or_create(
        proveedor=provider,
        evento_id=event_id,
        defaults={
            "contrato": contrato,
            "estado_recibido": status,
            "payload_sha256": payload_sha256,
        },
    )
    if not creado:
        return contrato, False

    nuevo_estado = {
        "sent": ContratoAdopcion.Estado.EN_FIRMA,
        "pending": ContratoAdopcion.Estado.EN_FIRMA,
        "viewed": ContratoAdopcion.Estado.EN_FIRMA,
        "in_progress": ContratoAdopcion.Estado.EN_FIRMA,
        "signed": ContratoAdopcion.Estado.FIRMADO,
        "completed": ContratoAdopcion.Estado.FIRMADO,
        "declined": ContratoAdopcion.Estado.RECHAZADO,
        "rejected": ContratoAdopcion.Estado.RECHAZADO,
        "expired": ContratoAdopcion.Estado.EXPIRADO,
    }[status.lower()]
    anterior = contrato.estado
    estados_terminales = {
        ContratoAdopcion.Estado.FIRMADO,
        ContratoAdopcion.Estado.RECHAZADO,
        ContratoAdopcion.Estado.EXPIRADO,
    }
    if anterior not in estados_terminales:
        contrato.estado = nuevo_estado
        if nuevo_estado == ContratoAdopcion.Estado.FIRMADO:
            contrato.firmado_en = occurred_at or timezone.now()
        contrato.save(update_fields=["estado", "firmado_en", "actualizado_en"])

        tipo_evento = {
            ContratoAdopcion.Estado.FIRMADO: SolicitudEvento.Tipo.CONTRATO_FIRMADO,
            ContratoAdopcion.Estado.RECHAZADO: SolicitudEvento.Tipo.CONTRATO_RECHAZADO,
            ContratoAdopcion.Estado.EXPIRADO: SolicitudEvento.Tipo.CONTRATO_EXPIRADO,
        }.get(nuevo_estado)
        if tipo_evento and anterior != nuevo_estado:
            SolicitudEvento.objects.create(
                solicitud=contrato.solicitud,
                tipo=tipo_evento,
                estado_nuevo=contrato.solicitud.estado,
                descripcion=f"El proveedor informó: {status.lower()}.",
                ocurrido_en=occurred_at or timezone.now(),
            )
    webhook.procesado_en = timezone.now()
    webhook.save(update_fields=["procesado_en"])
    return contrato, True
