"""Composición determinista del PNG final a partir del fondo y la ficha pública."""

import json
import sys
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps


ANCHO, ALTO = 1080, 1350
VERDE = "#103f32"
CREMA = "#fffaf0"
MENTA = "#d8f1e4"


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
    else:
        componer("fondo.png", sys.argv[1], datos["ficha"], datos["texto"], "publicacion.png")
