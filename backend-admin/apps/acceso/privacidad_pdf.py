"""Plantilla de lectura para la exportación de datos personales de Petly."""

import re
import unicodedata
from html.parser import HTMLParser
from io import BytesIO
from pathlib import Path
from threading import Lock
from xml.sax.saxutils import escape

import reportlab
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Indenter, LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle


_VERDE = HexColor("#166653")
_TINTA = HexColor("#183A30")
_MENTA = HexColor("#E3FAF1")
_BORDE = HexColor("#CBDED4")
_SUAVE = HexColor("#F4F9F6")
_NARANJA = HexColor("#FFBD72")
_FUENTES = Path(reportlab.__file__).parent / "fonts"
pdfmetrics.registerFont(TTFont("PetlyDatos", str(_FUENTES / "Vera.ttf")))
pdfmetrics.registerFont(TTFont("PetlyDatosNegrita", str(_FUENTES / "VeraBd.ttf")))
_RENDER_LOCK = Lock()  # ReportLab no admite usar el mismo objeto TTFont en documentos simultáneos.

_GRUPOS = (
    ("Cuenta e identidad", (
        ("spring_boot", "cuenta", "Datos de la cuenta"),
        ("django", "usuario", "Registro del adoptante"),
        ("django", "perfil", "Perfil y cuestionario"),
        ("django", "verificacion_identidad", "Verificación de identidad"),
        ("django", "guia_adopcion", "Guía de adopción"),
    )),
    ("Preferencias y permisos", (
        ("spring_boot", "favoritos", "Mascotas favoritas"),
        ("spring_boot", "disponibilidad", "Disponibilidad semanal"),
        ("spring_boot", "preferencias_notificacion", "Canales de notificación"),
        ("spring_boot", "autorizaciones", "Permisos de consulta"),
        ("django", "autorizaciones", "Detalle de autorizaciones"),
        ("django", "criterios_de_aviso", "Criterios de aviso"),
        ("django", "avisos", "Avisos recibidos"),
    )),
    ("Trámites de adopción", (
        ("django", "solicitudes_adopcion", "Solicitudes y contratos"),
        ("django", "seguimientos", "Seguimientos"),
        ("django", "reportes_bienestar", "Reportes de bienestar"),
        ("django", "asesorias_veterinarias", "Asesorías veterinarias"),
        ("django", "expedientes", "Expedientes"),
    )),
    ("Conversaciones y actividad", (
        ("django", "conversaciones", "Conversaciones"),
        ("django", "reportes_de_conversacion", "Reportes de conversación"),
        ("spring_boot", "resenas", "Reseñas de albergues"),
        ("spring_boot", "comentarios_casos_exito", "Comentarios en historias"),
        ("spring_boot", "reacciones_casos_exito", "Reacciones a historias"),
        ("django", "historias_adopcion", "Historias de adopción"),
        ("django", "auditoria", "Historial de actividad"),
        ("django", "archivos_privados", "Archivos asociados"),
        ("django", "retenciones", "Conservación de datos"),
    )),
)
_ETIQUETAS = {
    "first_name": "Nombres", "last_name": "Apellidos", "username": "Nombre de usuario",
    "email": "Correo electrónico", "correo": "Correo electrónico",
    "telefono": "Teléfono", "rol": "Rol", "id": "Identificador", "dni": "DNI", "documento_numero": "Número de documento",
    "fecha_emision": "Fecha de emisión", "codigo_ubigeo": "Código de ubigeo", "dia_semana": "Día de la semana",
    "descripcion": "Descripción", "categoria": "Categoría", "accion": "Acción", "contenido_html": "Texto del contrato",
    "contenido_sha256": "Huella SHA-256", "snapshot": "Datos del contrato", "date_joined": "Fecha de registro",
    "created_at": "Creado el", "updated_at": "Actualizado el", "notificacion": "Notificación",
    "calificacion": "Calificación", "experiencia_previa": "Experiencia previa",
    "documento_firmado": "Documento firmado", "archivo": "Archivo",
    "acepto_terminos": "Aceptó los términos", "fecha_aceptacion_terminos": "Fecha de aceptación de términos",
    "tipo_vivienda": "Tipo de vivienda", "motivo_adopcion": "Motivo de adopción",
    "hora_inicio": "Hora de inicio", "hora_fin": "Hora de fin", "whatsapp": "WhatsApp", "push": "Notificaciones push",
    "tiene_ninos": "Tiene niños", "preferencia_tamanio": "Tamaño preferido", "tamaño_bytes": "Tamaño en bytes",
}


class _TextoContrato(HTMLParser):
    _BLOQUES = {"p", "br", "li", "h1", "h2", "h3", "div", "tr", "hr"}

    def __init__(self):
        super().__init__()
        self.partes = []
        self.omitir = None

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"}:
            self.omitir = tag
        elif tag == "br":
            self.partes.append("\n")

    def handle_endtag(self, tag):
        if tag == self.omitir:
            self.omitir = None
        elif not self.omitir and tag in self._BLOQUES:
            self.partes.append("\n")
        elif not self.omitir and tag in {"td", "th"}:
            self.partes.append(" | ")

    def handle_data(self, data):
        if not self.omitir:
            self.partes.append(data)


def _etiqueta(clave):
    texto = clave.replace("_", " ")
    return _ETIQUETAS.get(clave, texto[:1].upper() + texto[1:])


def _seguro(texto):
    glifos = pdfmetrics.getFont("PetlyDatos").face.charToGlyph
    visible = "".join(
        letra if ord(letra) in glifos or letra == "\n"
        else " " if letra.isspace()
        else f"[U+{ord(letra):04X}]"
        for letra in unicodedata.normalize("NFC", str(texto))
        if letra == "\n" or ord(letra) >= 32 or letra == "\t"
    )
    return escape(visible).replace("\n", "<br/>")


def _valor(clave, valor):
    if isinstance(valor, bool):
        return "Sí" if valor else "No"
    if valor is None or valor == "":
        return "-"
    if clave == "contenido_html" and isinstance(valor, str):
        parser = _TextoContrato()
        parser.feed(valor)
        parser.close()
        return re.sub(r"\n\s*\n", "\n", "".join(parser.partes)).strip() or "-"
    return valor


def _estilos():
    normal = ParagraphStyle("Cuerpo", fontName="PetlyDatos", fontSize=9.25, leading=14, textColor=_TINTA)
    return {
        "normal": normal,
        "detalle": ParagraphStyle("Detalle", parent=normal, fontSize=8.25, leading=13),
        "rotulo": ParagraphStyle("Rótulo", parent=normal, fontName="PetlyDatosNegrita", fontSize=8.25),
        "titulo": ParagraphStyle("Título", parent=normal, fontName="PetlyDatosNegrita",
                                 fontSize=30, leading=36, textColor=_VERDE, spaceAfter=5),
        "grupo": ParagraphStyle("Grupo", parent=normal, fontName="PetlyDatosNegrita", fontSize=13, leading=18,
                                textColor=_VERDE, backColor=_MENTA, borderPadding=(6, 9, 6, 9),
                                spaceBefore=18, spaceAfter=11, keepWithNext=True),
        "seccion": ParagraphStyle("Sección", parent=normal, fontName="PetlyDatosNegrita", fontSize=10,
                                  textColor=_VERDE, spaceBefore=6, spaceAfter=4, keepWithNext=True),
    }


def _tabla(filas, ancho, estilos):
    contenido = [[Paragraph(_seguro(_etiqueta(k)), estilos["rotulo"]), Paragraph(_seguro(v), estilos["normal"])]
                 for k, v in filas]
    tabla = LongTable(contenido, colWidths=[ancho * 0.29, ancho * 0.71], hAlign="LEFT", splitInRow=1)
    tabla.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [_SUAVE, white]),
        ("LINEBELOW", (0, 0), (-1, -1), 0.35, _BORDE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return tabla


def _registro(historia, datos, ancho, estilos, nivel=0):
    if isinstance(datos, list):
        for numero, elemento in enumerate(datos, start=1):
            if isinstance(elemento, (dict, list)) and len(datos) > 1:
                historia.append(Paragraph(f"Registro {numero:02d}", estilos["seccion"]))
            _registro(historia, elemento, ancho, estilos, nivel)
            historia.append(Spacer(1, 4))
        return
    if not isinstance(datos, dict):
        historia.append(Paragraph(_seguro(_valor("", datos)), estilos["normal"]))
        return

    filas = []
    bloques = []
    for clave, valor in datos.items():
        if clave == "contenido_base64":
            continue
        if isinstance(valor, (dict, list)):
            if valor:
                bloques.append((clave, valor))
        else:
            filas.append((clave, _valor(clave, valor)))
    if filas:
        historia.append(_tabla(filas, ancho, estilos))
    for clave, valor in bloques:
        sangria = min(10, 30 - nivel)
        historia.append(Paragraph(_seguro(_etiqueta(clave)), estilos["seccion"]))
        historia.append(Indenter(left=sangria))
        _registro(historia, valor, ancho - sangria, estilos, nivel + sangria)
        historia.append(Indenter(left=-sangria))


def _decorar_pagina(canvas, documento):
    ancho, alto = A4
    margen = documento.leftMargin
    canvas.saveState()
    canvas.setFillColor(_VERDE)
    canvas.rect(0, alto - 19 * mm, ancho, 19 * mm, fill=1, stroke=0)
    canvas.setFillColor(_NARANJA)
    centro = margen + 8
    base = alto - 32
    for x, y in ((-5, 4), (-2, 8), (2, 8), (5, 4)):
        canvas.circle(centro + x, base + y, 1.65, fill=1, stroke=0)
    canvas.ellipse(centro - 4, base - 4, centro + 4, base + 2, fill=1, stroke=0)
    canvas.setFillColor(white)
    canvas.setFont("PetlyDatosNegrita", 17)
    canvas.drawString(margen + 24, alto - 33, "Petly")
    canvas.setFont("PetlyDatos", 8)
    canvas.drawRightString(ancho - margen, alto - 31, "PORTABILIDAD DE DATOS")
    canvas.setStrokeColor(_BORDE)
    canvas.line(margen, 16 * mm, ancho - margen, 16 * mm)
    canvas.setFillColor(_VERDE)
    canvas.drawString(margen, 11 * mm, "Petly  ·  Copia de datos personales")
    canvas.drawRightString(ancho - margen, 11 * mm, f"Página {documento.page}")
    canvas.restoreState()


def generar_pdf_privacidad(exportacion):
    buffer = BytesIO()
    documento = SimpleDocTemplate(
        buffer, pagesize=A4, leftMargin=17 * mm, rightMargin=17 * mm,
        topMargin=27 * mm, bottomMargin=21 * mm, title="Mis datos en Petly", author="Petly",
    )
    estilos = _estilos()
    fecha = exportacion["generado_en"].strftime("%d/%m/%Y · %H:%M")
    historia = [
        Paragraph("Mis datos en Petly", estilos["titulo"]),
        Paragraph("Copia personal de tu cuenta, tus preferencias y tu actividad de adopción.", estilos["normal"]),
        Spacer(1, 8),
        Paragraph(_seguro(f"Generado el {fecha} (hora de Lima)"), estilos["detalle"]),
        Paragraph(_seguro(f"Referencia de exportación: {exportacion['operacion_id']}"), estilos["detalle"]),
    ]
    if exportacion["django"].get("archivos_privados"):
        historia.append(Paragraph(
            "El informe incluye los nombres de tus archivos asociados.",
            estilos["detalle"],
        ))
    fuentes = ("spring_boot", "django")
    cubiertas = {origen: set() for origen in fuentes}
    ancho = documento.width - 12
    for grupo, secciones in _GRUPOS:
        historia.append(Paragraph(grupo, estilos["grupo"]))
        cantidad_original = len(historia)
        for origen, clave, titulo in secciones:
            cubiertas[origen].add(clave)
            datos = exportacion[origen].get(clave)
            if datos is None or datos == [] or datos == {}:
                continue
            historia.append(Paragraph(titulo, estilos["seccion"]))
            _registro(historia, datos, ancho, estilos)
        if len(historia) == cantidad_original:
            historia.pop()
    for origen in fuentes:
        adicionales = {k: v for k, v in exportacion[origen].items()
                       if k not in cubiertas[origen] and k not in {"formato", "generado_en"}}
        if adicionales:
            titulo = "Otros datos de la cuenta" if origen == "spring_boot" else "Otros datos de adopción"
            historia.append(Paragraph(titulo, estilos["grupo"]))
            _registro(historia, adicionales, ancho, estilos)
    with _RENDER_LOCK:
        documento.build(historia, onFirstPage=_decorar_pagina, onLaterPages=_decorar_pagina)
    buffer.seek(0)
    return buffer
