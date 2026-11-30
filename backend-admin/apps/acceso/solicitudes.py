"""Reglas transaccionales para las decisiones de solicitudes de adopción."""
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.mascotas.models import Mascota
from .models import AdoptanteProfile, Autorizacion, SolicitudAdopcion, SolicitudEvento, AvisoExterno
from .auditoria import registrar_evento_auditoria

TRANSICIONES = {
    SolicitudAdopcion.Estado.PENDIENTE: [
        SolicitudAdopcion.Estado.OBSERVADA,
        SolicitudAdopcion.Estado.APROBADA,
        SolicitudAdopcion.Estado.RECHAZADA,
        SolicitudAdopcion.Estado.CANCELADA,
    ],
    SolicitudAdopcion.Estado.OBSERVADA: [
        SolicitudAdopcion.Estado.APROBADA,
        SolicitudAdopcion.Estado.RECHAZADA,
        SolicitudAdopcion.Estado.CANCELADA,
    ],
    SolicitudAdopcion.Estado.APROBADA: [SolicitudAdopcion.Estado.ENTREGADA],
    SolicitudAdopcion.Estado.RECHAZADA: [],
    SolicitudAdopcion.Estado.CANCELADA: [],
    SolicitudAdopcion.Estado.ENTREGADA: [],
}


@transaction.atomic
def cambiar_estado_solicitud(solicitud_id, nuevo_estado, usuario, observaciones=None, entrega_data=None):
    """Aplica una transición bajo bloqueo para evitar dobles aprobaciones."""
    # Todas las transiciones y envíos toman primero la misma mascota.
    mascota_id = SolicitudAdopcion.objects.values_list("mascota_id", flat=True).get(pk=solicitud_id)
    mascota = Mascota.objects.select_for_update().get(pk=mascota_id)
    solicitud = SolicitudAdopcion.objects.select_for_update().get(pk=solicitud_id)
    solicitud.mascota = mascota
    actual = solicitud.estado

    if nuevo_estado == SolicitudAdopcion.Estado.CANCELADA and (
        getattr(usuario, "rol", None) != "ADOPTANTE"
        or solicitud.adoptante_id != usuario.pk
    ):
        raise ValidationError({
            "estado": "Solo el adoptante titular puede cancelar esta solicitud.",
        })

    if nuevo_estado not in TRANSICIONES.get(actual, []):
        raise ValidationError({
            "estado": f"Transición no permitida: {actual} -> {nuevo_estado}.",
            "transiciones_validas": TRANSICIONES.get(actual, []),
        })

    if nuevo_estado == SolicitudAdopcion.Estado.ENTREGADA:
        if not entrega_data:
            raise ValidationError({"estado": "Completa el formulario de satisfacción para confirmar la entrega."})
        if solicitud.estado_revision_veterinaria != SolicitudAdopcion.RevisionVeterinaria.APTA:
            raise ValidationError({"estado_revision_veterinaria": "La revisión veterinaria debe estar aprobada."})
        if not solicitud.fecha_recojo_programado:
            raise ValidationError({"fecha_recojo_programado": "Programa el recojo antes de confirmar la entrega."})
        from apps.contratos.models import ContratoAdopcion

        contrato = getattr(solicitud, "contrato_adopcion", None)
        if (
            contrato is None
            or contrato.estado != ContratoAdopcion.Estado.FIRMADO
            or not contrato.documento_firmado
        ):
            raise ValidationError({
                "estado": "La adopción solo puede cerrarse con un contrato firmado y entregado.",
            })
        if contrato.modo_firma == ContratoAdopcion.ModoFirma.CODIGO:
            from apps.contratos.models import CodigoFirmaContrato, ConsentimientoFirmaContrato
            roles = set(ConsentimientoFirmaContrato.objects.filter(
                contrato=contrato, version_hash=contrato.contenido_sha256,
            ).values_list("rol_firmante", flat=True))
            if roles != set(CodigoFirmaContrato.RolFirmante.values):
                raise ValidationError({"estado": "Falta el consentimiento vigente de ambas partes para esta versión del contrato."})

    requiere_motivo = nuevo_estado in (
        SolicitudAdopcion.Estado.OBSERVADA,
        SolicitudAdopcion.Estado.RECHAZADA,
    )
    motivo = (observaciones or "").strip()
    if requiere_motivo and not motivo:
        raise ValidationError({"observaciones_revision": "Indica el motivo de la observación o el rechazo."})

    ahora = timezone.now()
    if nuevo_estado == SolicitudAdopcion.Estado.APROBADA:
        if mascota.estado != Mascota.Estado.DISPONIBLE:
            raise ValidationError({"estado": "La mascota ya no está disponible para aprobación."})
        otra_aprobada = SolicitudAdopcion.objects.filter(
            mascota=mascota,
            estado__in=[SolicitudAdopcion.Estado.APROBADA, SolicitudAdopcion.Estado.ENTREGADA],
        ).exclude(pk=solicitud.pk).exists()
        if otra_aprobada:
            raise ValidationError({"estado": "Ya existe otra solicitud aprobada para esta mascota."})

        from .eligibilidad import comprobar_elegibilidad
        if not solicitud.adoptante:
            # Compatibilidad con solicitudes históricas vinculadas por documento.
            perfil = AdoptanteProfile.objects.filter(documento_numero=solicitud.postulante.documento_numero).first() if solicitud.postulante else None
            if not perfil:
                raise ValidationError({"perfil": "No se encontró el titular de la solicitud."})
            titular = perfil.user
        else:
            titular = solicitud.adoptante
        comprobar_elegibilidad(titular, solicitud.albergue_id, bloquear=True)

    solicitud.estado = nuevo_estado
    update_fields = ["estado", "actualizado_en"]
    if nuevo_estado != SolicitudAdopcion.Estado.CANCELADA:
        solicitud.revisado_por = usuario
        solicitud.fecha_revision = ahora
        update_fields.extend(["revisado_por", "fecha_revision"])
    if observaciones is not None:
        solicitud.observaciones_revision = motivo
        update_fields.append("observaciones_revision")

    if nuevo_estado == SolicitudAdopcion.Estado.APROBADA:
        # La mascota queda reservada mientras se coordina la entrega.
        mascota.estado = Mascota.Estado.EN_PROCESO
        mascota.save(update_fields=["estado", "actualizado_en"])
    elif nuevo_estado == SolicitudAdopcion.Estado.RECHAZADA and actual == SolicitudAdopcion.Estado.APROBADA:
        # Liberar la mascota al cancelar una aprobación, si no hay otra adopción activa.
        hay_otra = SolicitudAdopcion.objects.filter(
            mascota=mascota,
            estado__in=[SolicitudAdopcion.Estado.APROBADA, SolicitudAdopcion.Estado.ENTREGADA],
        ).exclude(pk=solicitud.pk).exists()
        if not hay_otra and mascota.estado == Mascota.Estado.EN_PROCESO:
            mascota.estado = Mascota.Estado.DISPONIBLE
            mascota.save(update_fields=["estado", "actualizado_en"])
    elif nuevo_estado == SolicitudAdopcion.Estado.ENTREGADA:
        solicitud.fecha_entrega = ahora.date()
        solicitud.entrega_satisfaccion = entrega_data["satisfaccion_entrega"]
        solicitud.entrega_observaciones = entrega_data.get("entrega_observaciones", "").strip()
        solicitud.entrega_confirmada_en = ahora
        solicitud.entrega_confirmada_por = usuario
        update_fields.extend([
            "fecha_entrega", "entrega_satisfaccion", "entrega_observaciones",
            "entrega_confirmada_en", "entrega_confirmada_por",
        ])
        mascota.estado = Mascota.Estado.ADOPTADO
        mascota.fecha_adopcion = ahora.date()
        mascota.save(update_fields=["estado", "fecha_adopcion", "actualizado_en"])

    solicitud.save(update_fields=update_fields)
    tipo_evento = {
        SolicitudAdopcion.Estado.OBSERVADA: SolicitudEvento.Tipo.OBSERVADA,
        SolicitudAdopcion.Estado.APROBADA: SolicitudEvento.Tipo.APROBADA,
        SolicitudAdopcion.Estado.RECHAZADA: SolicitudEvento.Tipo.RECHAZADA,
        SolicitudAdopcion.Estado.CANCELADA: SolicitudEvento.Tipo.CANCELADA,
        SolicitudAdopcion.Estado.ENTREGADA: SolicitudEvento.Tipo.ENTREGADA,
    }[nuevo_estado]
    evento = SolicitudEvento.objects.create(
        solicitud=solicitud,
        tipo=tipo_evento,
        estado_anterior=actual,
        estado_nuevo=nuevo_estado,
        descripcion=("La mascota fue entregada y la adopción quedó registrada."
                     if nuevo_estado == SolicitudAdopcion.Estado.ENTREGADA else motivo),
        ocurrido_en=ahora,
        actor=usuario,
        visible_adoptante=True,
    )
    if solicitud.adoptante_id:
        AvisoExterno.objects.create(evento=evento)
    registrar_evento_auditoria(
        usuario,
        accion=f"SOLICITUD_{nuevo_estado}",
        recurso_tipo="SOLICITUD_ADOPCION",
        recurso_id=solicitud.pk,
        ocurrido_en=ahora,
    )
    return solicitud
