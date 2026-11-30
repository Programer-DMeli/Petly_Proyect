"""Firma electrónica con código de un solo uso en notificaciones privadas."""
import base64
import hashlib
import hmac
import io
import secrets
from datetime import timedelta
from xml.sax.saxutils import escape

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.files.base import ContentFile
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from rest_framework.exceptions import PermissionDenied, Throttled

from apps.acceso.auditoria import registrar_evento_auditoria
from apps.acceso.models import SolicitudEvento, User
from .models import CodigoFirmaContrato, ConsentimientoFirmaContrato, ContratoAdopcion

VIGENCIA_CODIGO = timedelta(minutes=5)
ESPERA_REENVIO_SEGUNDOS = 30
MAX_REENVIO = 3
MAX_INTENTOS = 5


def _cifrador():
    clave = base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest())
    return Fernet(clave)


def _hash_codigo(contrato, firmante, codigo):
    mensaje = f"{contrato.public_id}:{firmante.pk}:{codigo}".encode("utf-8")
    return hmac.new(settings.SECRET_KEY.encode("utf-8"), mensaje, hashlib.sha256).hexdigest()


def codigo_para_notificacion(evento, usuario):
    """Revela el código solo al destinatario y mientras siga válido."""
    codigo = getattr(evento, "codigo_firma_privado", None)
    if (
        codigo is None or evento.destinatario_id != usuario.pk or codigo.firmante_id != usuario.pk
        or codigo.rol_firmante != usuario.rol or not codigo.codigo_cifrado
        or codigo.version_hash != codigo.contrato.contenido_sha256
        or codigo.usado_en or codigo.invalidado_en or codigo.vence_en <= timezone.now()
    ):
        return None
    try:
        return _cifrador().decrypt(codigo.codigo_cifrado.encode("ascii")).decode("ascii")
    except (InvalidToken, UnicodeDecodeError, ValueError):
        return None


def redactar_codigos_vencidos(ahora=None):
    ahora = ahora or timezone.now()
    vencidos = CodigoFirmaContrato.objects.filter(
        vence_en__lte=ahora, usado_en__isnull=True, invalidado_en__isnull=True,
    )
    actualizados = 0
    for codigo in vencidos.iterator():
        CodigoFirmaContrato.objects.filter(pk=codigo.pk, invalidado_en__isnull=True).update(
            codigo_cifrado="", invalidado_en=ahora,
        )
        SolicitudEvento.objects.filter(pk=codigo.notificacion_id).update(descripcion="")
        actualizados += 1
    return actualizados


def _partes_firmantes(contrato, usuario):
    solicitud = contrato.solicitud
    if usuario.rol == User.Rol.ADOPTANTE and solicitud.adoptante_id == usuario.pk:
        return CodigoFirmaContrato.RolFirmante.ADOPTANTE
    if usuario.rol == User.Rol.ALBERGUE and solicitud.albergue.usuario_id == usuario.pk:
        return CodigoFirmaContrato.RolFirmante.ALBERGUE
    raise PermissionDenied("Solo puede firmar el adoptante titular o el responsable de este albergue.")


def _invalidar(codigo, ahora):
    codigo.codigo_cifrado = ""
    codigo.invalidado_en = ahora
    codigo.save(update_fields=["codigo_cifrado", "invalidado_en", "intentos"])
    SolicitudEvento.objects.filter(pk=codigo.notificacion_id).update(descripcion="")


@transaction.atomic
def emitir_codigo(contrato_id, usuario, reenviar=False, version_hash=None):
    ahora = timezone.now()
    redactar_codigos_vencidos(ahora)
    contrato = ContratoAdopcion.objects.select_for_update().select_related(
        "solicitud__adoptante", "solicitud__albergue__usuario"
    ).get(pk=contrato_id)
    rol = _partes_firmantes(contrato, usuario)
    if version_hash != contrato.contenido_sha256:
        raise DjangoValidationError("La versión del contrato cambió. Actualiza y revisa la versión vigente.")
    if contrato.modo_firma != ContratoAdopcion.ModoFirma.CODIGO:
        raise DjangoValidationError("Este contrato utiliza otro mecanismo de firma.")
    if contrato.estado in (ContratoAdopcion.Estado.FIRMADO, ContratoAdopcion.Estado.RECHAZADO,
                           ContratoAdopcion.Estado.EXPIRADO):
        raise DjangoValidationError("Este contrato ya no admite nuevas solicitudes de firma.")
    if ConsentimientoFirmaContrato.objects.filter(
        contrato=contrato, version_hash=contrato.contenido_sha256, rol_firmante=rol,
    ).exists():
        raise DjangoValidationError("Ya confirmaste esta versión del contrato.")

    historial = CodigoFirmaContrato.objects.filter(
        contrato=contrato, firmante=usuario, rol_firmante=rol,
        version_hash=contrato.contenido_sha256,
    ).order_by("-creado_en", "-pk")
    activo = historial.filter(
        vence_en__gt=ahora, usado_en__isnull=True, invalidado_en__isnull=True,
    ).first()
    if activo and not reenviar:
        return activo, False

    ultimo = historial.first()
    reenvios = ultimo.reenvios if ultimo else 0
    if ultimo and (reenviar or activo is None):
        reenvios += 1
        segundos = int((ultimo.creado_en + timedelta(seconds=ESPERA_REENVIO_SEGUNDOS) - ahora).total_seconds())
        if segundos > 0:
            raise Throttled(wait=segundos, detail="Espera antes de solicitar otro código.")
        if reenvios > MAX_REENVIO:
            raise Throttled(detail="Se alcanzó el límite de reenvíos para esta versión del contrato.")
    else:
        reenvios = 0

    if activo:
        _invalidar(activo, ahora)

    codigos_version = CodigoFirmaContrato.objects.filter(
        contrato=contrato, version_hash=contrato.contenido_sha256,
    ).select_related("firmante")
    codigo_texto = f"{secrets.randbelow(1_000_000):06d}"
    while any(hmac.compare_digest(_hash_codigo(contrato, item.firmante, codigo_texto), item.codigo_hash)
              for item in codigos_version):
        codigo_texto = f"{secrets.randbelow(1_000_000):06d}"

    evento = SolicitudEvento.objects.create(
        solicitud=contrato.solicitud,
        destinatario=usuario,
        tipo=SolicitudEvento.Tipo.CODIGO_FIRMA_CONTRATO,
        estado_nuevo=contrato.solicitud.estado,
        descripcion="",
        actor=usuario,
        visible_adoptante=rol == CodigoFirmaContrato.RolFirmante.ADOPTANTE,
        ocurrido_en=ahora,
    )
    registro = CodigoFirmaContrato.objects.create(
        contrato=contrato,
        firmante=usuario,
        rol_firmante=rol,
        version_hash=contrato.contenido_sha256,
        codigo_hash=_hash_codigo(contrato, usuario, codigo_texto),
        codigo_cifrado=_cifrador().encrypt(codigo_texto.encode("ascii")).decode("ascii"),
        notificacion=evento,
        vence_en=ahora + VIGENCIA_CODIGO,
        reenvios=reenvios,
    )
    if contrato.estado == ContratoAdopcion.Estado.BORRADOR:
        contrato.estado = ContratoAdopcion.Estado.EN_FIRMA
        contrato.save(update_fields=["estado", "actualizado_en"])
    registrar_evento_auditoria(
        usuario, "CONTRATO_CODIGO_FIRMA_EMITIDO", "CONTRATO_ADOPCION",
        contrato.public_id, ahora,
    )
    return registro, True


def _pdf_firmado(contrato, consentimientos):
    salida = io.BytesIO()
    documento = SimpleDocTemplate(
        salida, pagesize=A4, rightMargin=20 * mm, leftMargin=20 * mm,
        topMargin=18 * mm, bottomMargin=18 * mm,
        title=f"Contrato de adopción {contrato.snapshot.get('contratoNumero', '')}",
    )
    estilos = getSampleStyleSheet()
    titulo = ParagraphStyle("PetlyTitulo", parent=estilos["Title"], textColor=colors.HexColor("#145c49"), alignment=TA_CENTER)
    normal = estilos["BodyText"]
    partes = contrato.snapshot
    historia = [
        Paragraph("Contrato de adopción responsable", titulo), Spacer(1, 8 * mm),
        Paragraph(f"Número: {escape(str(partes.get('contratoNumero', '')))}", normal),
        Paragraph(f"Versión del contrato: {contrato.contenido_sha256}", normal),
        Paragraph(f"Adoptante: {escape(str(partes.get('adoptanteNombre', '')))} · Documento: {escape(str(partes.get('adoptanteDocumento', '')))}", normal),
        Paragraph(f"Albergue: {escape(str(partes.get('albergueNombre', '')))} · Responsable: {escape(str(partes.get('albergueResponsable', '')))}", normal),
        Paragraph(f"Mascota: {escape(str(partes.get('mascotaNombre', '')))} · {escape(str(partes.get('mascotaEspecie', '')))} · Código {escape(str(partes.get('mascotaCodigo', '')))}", normal),
        Spacer(1, 5 * mm), Paragraph("Condiciones acordadas", estilos["Heading2"]),
        Paragraph(escape(str(partes.get("terminos", ""))).replace("\n", "<br/>"), normal),
        Spacer(1, 5 * mm), Paragraph("Consentimientos electrónicos", estilos["Heading2"]),
        Paragraph("Las partes aceptaron esta misma versión mediante código privado de un solo uso. Este mecanismo se describe como firma electrónica con código y no como firma digital certificada.", normal),
    ]
    tabla = [["Parte", "Cuenta", "Versión", "Fecha y hora (UTC)"]]
    for firma in consentimientos:
        tabla.append([
            "Adoptante" if firma.rol_firmante == CodigoFirmaContrato.RolFirmante.ADOPTANTE else "Responsable del albergue",
            escape(firma.firmante.email or firma.firmante.get_username()),
            firma.version_hash[:16],
            firma.consentido_en.isoformat(),
        ])
    firmas = Table(tabla, repeatRows=1, colWidths=[35 * mm, 48 * mm, 40 * mm, 45 * mm])
    firmas.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dff2e9")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#145c49")),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#a8cbb9")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    historia.extend([firmas, Spacer(1, 5 * mm), Paragraph("Conserva este documento con la solicitud de adopción.", normal)])
    documento.build(historia)
    return salida.getvalue()


@transaction.atomic
def _confirmar_firma(contrato_id, usuario, codigo_texto, version_hash, acepta):
    ahora = timezone.now()
    contrato = ContratoAdopcion.objects.select_for_update().select_related(
        "solicitud__adoptante", "solicitud__albergue__usuario"
    ).get(pk=contrato_id)
    rol = _partes_firmantes(contrato, usuario)
    if contrato.modo_firma != ContratoAdopcion.ModoFirma.CODIGO:
        raise DjangoValidationError("Este contrato no admite firma con código Petly.")
    if version_hash != contrato.contenido_sha256:
        raise DjangoValidationError("La versión del contrato cambió. Revísala y solicita un código nuevo.")
    if not acepta:
        raise DjangoValidationError("Confirma que revisaste y aceptas esta versión del contrato.")
    if contrato.estado in (ContratoAdopcion.Estado.FIRMADO, ContratoAdopcion.Estado.RECHAZADO,
                           ContratoAdopcion.Estado.EXPIRADO):
        raise DjangoValidationError("Este contrato ya no admite firmas.")
    if ConsentimientoFirmaContrato.objects.filter(
        contrato=contrato, version_hash=version_hash, rol_firmante=rol,
    ).exists():
        raise DjangoValidationError("Esta parte ya firmó esta versión del contrato.")

    codigo = CodigoFirmaContrato.objects.select_for_update().filter(
        contrato=contrato, firmante=usuario, rol_firmante=rol, version_hash=version_hash,
        usado_en__isnull=True, invalidado_en__isnull=True,
    ).order_by("-creado_en", "-pk").first()
    if codigo is None:
        raise DjangoValidationError("Solicita un código de firma desde tu cuenta.")
    if codigo.vence_en <= ahora:
        codigo.codigo_cifrado = ""
        codigo.invalidado_en = ahora
        codigo.save(update_fields=["codigo_cifrado", "invalidado_en"])
        SolicitudEvento.objects.filter(pk=codigo.notificacion_id).update(descripcion="")
        error = "El código venció. Solicita uno nuevo desde Notificaciones."
    elif not hmac.compare_digest(_hash_codigo(contrato, usuario, codigo_texto), codigo.codigo_hash):
        codigo.intentos += 1
        agotado = codigo.intentos >= MAX_INTENTOS
        if agotado:
            _invalidar(codigo, ahora)
        else:
            codigo.save(update_fields=["intentos"])
        # Raising inside the atomic block would undo the attempt counter.
        error = ("Se agotaron los intentos. Solicita un código nuevo." if agotado
                 else f"Código incorrecto. Intentos restantes: {MAX_INTENTOS - codigo.intentos}.")
    else:
        codigo.usado_en = ahora
        codigo.codigo_cifrado = ""
        codigo.save(update_fields=["usado_en", "codigo_cifrado"])
        SolicitudEvento.objects.filter(pk=codigo.notificacion_id).update(descripcion="")
        consentimiento = ConsentimientoFirmaContrato.objects.create(
            contrato=contrato, firmante=usuario, rol_firmante=rol,
            version_hash=version_hash, consentido_en=ahora,
        )
        registrar_evento_auditoria(
            usuario, "CONTRATO_FIRMADO_CON_CODIGO", "CONTRATO_ADOPCION",
            contrato.public_id, ahora,
        )
        CodigoFirmaContrato.objects.filter(
            contrato=contrato, firmante=usuario, version_hash=version_hash,
            usado_en__isnull=True, invalidado_en__isnull=True,
        ).exclude(pk=codigo.pk).update(codigo_cifrado="", invalidado_en=ahora)
        partes = list(ConsentimientoFirmaContrato.objects.filter(
            contrato=contrato, version_hash=version_hash,
        ).select_related("firmante"))
        roles_firmados = {item.rol_firmante for item in partes}
        if roles_firmados == set(CodigoFirmaContrato.RolFirmante.values):
            pdf = _pdf_firmado(contrato, partes)
            contrato.documento_firmado.save(
                f"contrato-{contrato.public_id}.pdf", ContentFile(pdf), save=False,
            )
            contrato.estado = ContratoAdopcion.Estado.FIRMADO
            contrato.firmado_en = ahora
            contrato.error_integracion = ""
            contrato.save(update_fields=["documento_firmado", "estado", "firmado_en", "error_integracion", "actualizado_en"])
            SolicitudEvento.objects.create(
                solicitud=contrato.solicitud,
                tipo=SolicitudEvento.Tipo.CONTRATO_FIRMADO,
                estado_nuevo=contrato.solicitud.estado,
                descripcion="El adoptante y el albergue confirmaron la misma versión del contrato.",
                actor=usuario,
                visible_adoptante=True,
                ocurrido_en=ahora,
            )
        else:
            contrato.estado = ContratoAdopcion.Estado.EN_FIRMA
            contrato.save(update_fields=["estado", "actualizado_en"])
        resultado = (consentimiento, contrato)

    if "error" in locals():
        return {"error": error}
    return resultado


def confirmar_firma(contrato_id, usuario, codigo_texto, version_hash, acepta):
    resultado = _confirmar_firma(contrato_id, usuario, codigo_texto, version_hash, acepta)
    if isinstance(resultado, dict) and "error" in resultado:
        raise DjangoValidationError(resultado["error"])
    return resultado
