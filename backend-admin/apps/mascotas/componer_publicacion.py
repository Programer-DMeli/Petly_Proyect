"""Composición determinista del PNG final a partir del fondo y la ficha pública."""

import json
import sys
from datetime import datetime
from functools import lru_cache
from math import hypot
from pathlib import Path
from zoneinfo import ZoneInfo

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps


ANCHO, ALTO = 1080, 1350
VERDE = "#103f32"
CREMA = "#fffaf0"
MENTA = "#d8f1e4"
PLANTILLA_MASCOTA = "adoptame-v1"
FONDO_MASCOTA = Path(__file__).with_name("arte") / f"{PLANTILLA_MASCOTA}.webp"
RESUMEN_NEUTRO = "Estoy buscando un hogar. Si quieres conocerme, escribe al albergue."


@lru_cache(maxsize=64)
def fuente(tamano, negrita):
    nombre = "DejaVuSans-Bold.ttf" if negrita else "DejaVuSans.ttf"
    return ImageFont.truetype(nombre, tamano)


def partir(draw, texto, tipografia, ancho):
    lineas, linea = [], ""
    for palabra in texto.split():
        propuesta = f"{linea} {palabra}".strip()
        if draw.textlength(propuesta, font=tipografia) <= ancho:
            linea = propuesta
            continue
        if linea:
            lineas.append(linea)
        linea = ""
        for caracter in palabra:
            if draw.textlength(linea + caracter, font=tipografia) > ancho:
                lineas.append(linea)
                linea = ""
            linea += caracter
    if linea:
        lineas.append(linea)
    return lineas


def rotulo(draw, texto, x, y, *, ancho=920, tamano=36, max_lineas=2, color=VERDE, negrita=False):
    for puntos in range(tamano, 15, -2):
        tipo = fuente(puntos, negrita)
        lineas = partir(draw, str(texto), tipo, ancho)
        if len(lineas) <= max_lineas:
            break
    if len(lineas) > max_lineas:
        lineas = lineas[:max_lineas]
        while draw.textlength(lineas[-1] + "…", font=tipo) > ancho:
            lineas[-1] = lineas[-1][:-1]
        lineas[-1] += "…"
    for linea in lineas:
        draw.text((x, y), linea, fill=color, font=tipo, anchor="lt")
        y += round(puntos * 1.23)
    return y


def plantilla(fondo, etiqueta, titulo):
    with Image.open(fondo) as base:
        arte = ImageOps.fit(base.convert("RGB"), (ANCHO, ALTO), method=Image.Resampling.LANCZOS)
    imagen = arte.copy()
    draw = ImageDraw.Draw(imagen)
    draw.rounded_rectangle((46, 46, 1034, 1304), radius=56, fill=CREMA)
    draw.rounded_rectangle((68, 67, 1012, 298), radius=38, fill=VERDE)
    rotulo(draw, f"PETLY  /  {etiqueta}", 105, 101, tamano=25, color=MENTA, negrita=True)
    rotulo(draw, titulo, 105, 158, ancho=865, tamano=62, color=CREMA, negrita=True)
    return imagen, arte, draw


def pegar_retrato(imagen, retrato):
    mascara = Image.new("L", retrato.size)
    x, y = retrato.size
    ImageDraw.Draw(mascara).rounded_rectangle((0, 0, x - 1, y - 1), radius=38, fill=255)
    imagen.paste(retrato, (68, 314), mascara)


def componer(fondo, foto, ficha, texto, destino):
    imagen, _, draw = plantilla(fondo, "EN ADOPCIÓN", texto["titulo"])
    with Image.open(foto) as original:
        original = ImageOps.exif_transpose(original).convert("RGBA")
        opaco = Image.new("RGBA", original.size, MENTA)
        opaco.alpha_composite(original)
        opaco = opaco.convert("RGB")
        retrato = ImageOps.fit(opaco, (944, 658)).filter(ImageFilter.GaussianBlur(34))
        foto_completa = ImageOps.contain(opaco, retrato.size, method=Image.Resampling.LANCZOS)
        retrato.paste(foto_completa, ((944 - foto_completa.width) // 2, (658 - foto_completa.height) // 2))
    pegar_retrato(imagen, retrato)

    mascota = ficha["mascota"]
    y = rotulo(draw, mascota["nombre"], 96, 1001, tamano=54, max_lineas=1, negrita=True)
    detalles = "  ·  ".join(mascota[campo] for campo in ("especie", "edad", "tamanio") if mascota.get(campo))
    y = rotulo(draw, detalles, 98, y + 6, tamano=28, max_lineas=1)
    draw.rounded_rectangle((78, 1112, 1002, 1275), radius=30, fill=MENTA)
    rotulo(draw, texto["llamada_accion"], 101, 1135, ancho=876, tamano=36, max_lineas=1, negrita=True)
    rotulo(draw, ficha["nombre"], 102, 1187, ancho=874, tamano=29, max_lineas=1, negrita=True)
    contacto = "  ·  ".join(ficha[campo] for campo in ("telefono", "email") if ficha.get(campo))
    rotulo(draw, contacto, 102, 1230, ancho=874, tamano=27, max_lineas=1)
    imagen.save(destino, format="PNG", optimize=True)


def caja_centrada(draw, texto, caja, tamano, *, minimo=20, max_lineas=4,
                  color="#154d35", negrita=False, contorno=None):
    x0, y0, x1, y1 = caja
    for puntos in range(tamano, minimo - 1, -1):
        tipo = fuente(puntos, negrita)
        lineas = partir(draw, texto, tipo, x1 - x0)
        paso = round(puntos * 1.23)
        alto = len(lineas) * paso
        if len(lineas) <= max_lineas and alto <= y1 - y0:
            y = (y0 + y1 - alto) / 2
            for linea in lineas:
                draw.text(
                    ((x0 + x1) / 2, y), linea, font=tipo, fill=color, anchor="mt",
                    stroke_width=4 if contorno else 0, stroke_fill=contorno,
                )
                y += paso
            return True
    return False


def retrato_circular(imagen, foto):
    diametro = 510
    with Image.open(foto) as original:
        rgba = ImageOps.exif_transpose(original).convert("RGBA")
        opaco = Image.new("RGBA", rgba.size, "#fff6e5")
        opaco.alpha_composite(rgba)
        original_rgb = opaco.convert("RGB")

    # La diagonal completa queda dentro del círculo. La placa no tapa la foto.
    escala = 446 / hypot(*original_rgb.size)
    tamano = tuple(max(1, round(lado * escala)) for lado in original_rgb.size)
    completo = original_rgb.resize(tamano, Image.Resampling.LANCZOS)
    ancho, alto = completo.size
    x, y = (diametro - ancho) // 2, (diametro - alto) // 2 - 13
    banda = Image.new("RGB", (diametro, alto))
    banda.paste(completo.crop((0, 0, 1, alto)).resize((x, alto)), (0, 0))
    banda.paste(completo, (x, 0))
    banda.paste(completo.crop((ancho - 1, 0, ancho, alto)).resize((diametro - x - ancho, alto)), (x + ancho, 0))
    relleno = Image.new("RGB", (diametro, diametro))
    relleno.paste(banda.crop((0, 0, diametro, 1)).resize((diametro, y)), (0, 0))
    relleno.paste(banda, (0, y))
    relleno.paste(banda.crop((0, alto - 1, diametro, alto)).resize((diametro, diametro - y - alto)), (0, y + alto))
    suavizado = relleno.filter(ImageFilter.GaussianBlur(24))
    transicion = Image.new("L", relleno.size)
    ImageDraw.Draw(transicion).rectangle((x - 15, y - 15, x + ancho + 15, y + alto + 15), fill=255)
    relleno = Image.composite(relleno, suavizado, transicion.filter(ImageFilter.GaussianBlur(12)))
    relleno.paste(completo, (x, y))
    mascara = Image.new("L", relleno.size)
    ImageDraw.Draw(mascara).ellipse((0, 0, diametro - 1, diametro - 1), fill=255)
    imagen.paste(relleno, (285, 190), mascara)
    ImageDraw.Draw(imagen).ellipse((281, 186, 799, 704), outline="#154d35", width=9)


def componer_mascota(foto, ficha, texto, destino):
    verde, marfil = "#154d35", "#fffbee"
    with Image.open(FONDO_MASCOTA) as fondo:
        imagen = fondo.convert("RGB")
    draw = ImageDraw.Draw(imagen)
    draw.rounded_rectangle((45, 29, 1035, 1321), radius=51, outline=verde, width=5)
    caja_centrada(draw, "¡ADÓPTAME!", (85, 64, 995, 175), 94, negrita=True, contorno="#cce4d5")
    retrato_circular(imagen, foto)

    mascota = ficha["mascota"]
    draw.rounded_rectangle((237, 641, 843, 737), radius=47, fill=verde)
    caja_centrada(draw, mascota["nombre"].upper(), (257, 647, 753, 730), 65,
                  minimo=15, max_lineas=4, color=marfil, negrita=True)
    draw.ellipse((754, 624, 854, 724), fill=MENTA, outline=verde, width=5)
    draw.ellipse((785, 671, 823, 695), fill=verde)
    for caja in ((773, 660, 786, 678), (783, 645, 797, 665),
                 (802, 642, 816, 663), (821, 652, 835, 674)):
        draw.ellipse(caja, fill=verde)

    draw.rounded_rectangle((92, 767, 988, 1063), radius=48, fill="#eadfc7")
    draw.rounded_rectangle((87, 757, 993, 1055), radius=48, fill=marfil, outline="#f1e7d2", width=3)
    caja = (133, 780, 947, 915)
    if not caja_centrada(draw, texto.get("resumen_afiche") or RESUMEN_NEUTRO, caja, 37, minimo=33, max_lineas=3):
        caja_centrada(draw, RESUMEN_NEUTRO, caja, 37, max_lineas=3)
    for x, etiqueta, dato in ((211, "EDAD", mascota.get("edad")), (574, "TAMAÑO", mascota.get("tamanio"))):
        draw.rounded_rectangle((x, 929, x + 295, 979), radius=19, fill=verde)
        caja_centrada(draw, etiqueta, (x, 931, x + 295, 979), 29, color=marfil, negrita=True)
        caja_centrada(draw, dato or "Por confirmar", (x - 20, 987, x + 315, 1041),
                      35, max_lineas=1, negrita=True)

    caja_centrada(draw, "Más información", (93, 1071, 987, 1133), 47, negrita=True)
    draw.rounded_rectangle((87, 1139, 993, 1290), radius=34, fill=MENTA)
    caja_centrada(draw, ficha["nombre"], (109, 1147, 971, 1191), 30, max_lineas=2, negrita=True)
    contacto = "  ·  ".join(
        f"{etiqueta} {ficha[campo]}" for campo, etiqueta in (("telefono", "Tel.:"), ("email", "Correo:"))
        if ficha.get(campo)
    )
    caja_centrada(draw, contacto, (109, 1194, 971, 1280), 30, minimo=14, max_lineas=5)
    imagen.save(destino, format="PNG", optimize=True)


def horario_evento(evento):
    lima = ZoneInfo("America/Lima")
    inicio, fin = (
        datetime.fromisoformat(evento[campo]).astimezone(lima) for campo in ("inicio", "fin")
    )
    primer_dia = inicio.strftime("%d/%m/%Y · %H:%M")
    fin_visible = fin.strftime("%H:%M" if inicio.date() == fin.date() else "%d/%m/%Y · %H:%M")
    return f"{primer_dia} – {fin_visible} (Lima)"


def componer_evento(fondo, ficha, texto, destino):
    evento = ficha["evento"]
    imagen, arte, draw = plantilla(fondo, "EVENTO DE ADOPCIÓN", evento["titulo"])
    pegar_retrato(imagen, ImageOps.fit(arte, (944, 490), centering=(0.5, 0.46)))
    rotulo(draw, horario_evento(evento), 99, 843, ancho=878, tamano=35, max_lineas=1, negrita=True)
    rotulo(draw, evento["ubicacion"], 99, 903, ancho=878, tamano=38, negrita=True)
    rotulo(draw, ficha["nombre"], 100, 1010, ancho=878, tamano=33, max_lineas=1)
    draw.rounded_rectangle((78, 1090, 1002, 1275), radius=30, fill=MENTA)
    rotulo(draw, texto["llamada_accion"], 102, 1119, ancho=875, tamano=38, max_lineas=1, negrita=True)
    rotulo(draw, evento["contacto_publico"], 102, 1180, ancho=875, tamano=34, max_lineas=2)
    imagen.save(destino, format="PNG", optimize=True)


def componer_campana(fondo, ficha, texto, destino):
    categorias = {
        "EDUCATIVA": "CUIDADO RESPONSABLE",
        "MOTIVADORA": "COMUNIDAD PETLY",
        "ADOPCION": "ADOPCIÓN RESPONSABLE",
    }
    imagen, arte, draw = plantilla(fondo, categorias[ficha["campana"]["categoria"]], texto["titulo"])
    pegar_retrato(imagen, ImageOps.fit(arte, (944, 708)))
    draw.rounded_rectangle((78, 1052, 1002, 1275), radius=30, fill=MENTA)
    rotulo(draw, ficha["nombre"], 104, 1090, ancho=874, tamano=30, max_lineas=1)
    rotulo(draw, texto["llamada_accion"], 104, 1145, ancho=874, tamano=47, negrita=True)
    imagen.save(destino, format="PNG", optimize=True)


if __name__ == "__main__":
    datos = json.loads(Path("publicacion.json").read_text(encoding="utf-8"))
    if datos.get("tipo") == "EVENTO":
        componer_evento("fondo.png", datos["ficha"], datos["texto"], "publicacion.png")
    elif datos.get("tipo") == "CAMPANA":
        componer_campana("fondo.png", datos["ficha"], datos["texto"], "publicacion.png")
    elif datos["ficha"].get("plantilla") == PLANTILLA_MASCOTA:
        componer_mascota(sys.argv[1], datos["ficha"], datos["texto"], "publicacion.png")
    else:
        componer("fondo.png", sys.argv[1], datos["ficha"], datos["texto"], "publicacion.png")
