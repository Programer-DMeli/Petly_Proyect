from io import BytesIO
from uuid import uuid4

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible
from PIL import Image, ImageOps
from rest_framework import serializers


@deconstructible
class AlmacenamientoFotoAlbergue(FileSystemStorage):
    def __init__(self):
        super().__init__(
            location=settings.PRIVATE_FILES_ROOT,
            file_permissions_mode=0o600,
            directory_permissions_mode=0o700,
        )


def normalizar_foto_perfil(archivo):
    if archivo.size > 5 * 1024 * 1024:
        raise serializers.ValidationError("La foto debe pesar como máximo 5 MB.")
    try:
        with Image.open(archivo, formats=("JPEG", "PNG")) as imagen:
            if imagen.width * imagen.height > 24_000_000:
                raise serializers.ValidationError("La foto debe tener hasta 24 megapíxeles.")
            if getattr(imagen, "is_animated", False):
                raise serializers.ValidationError("Selecciona una foto fija.")
            orientada = ImageOps.exif_transpose(imagen)
            orientada.thumbnail((1400, 1400))
            rgba = orientada.convert("RGBA")
            resultado = Image.new("RGB", rgba.size, "#f7f5ed")
            resultado.paste(rgba, mask=rgba.getchannel("A"))
            salida = BytesIO()
            resultado.save(salida, format="JPEG", quality=88, optimize=True)
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        raise serializers.ValidationError("Selecciona una foto JPEG o PNG válida.") from error
    return ContentFile(salida.getvalue(), name=f"albergues/perfil/{uuid4().hex}.jpg")
