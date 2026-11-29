"""Colección privada de versiones ya renderizadas."""

from django.db import transaction
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from rest_framework import serializers
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .afiches import EsAlbergue, almacenamiento_afiches, ficha_evento
from .models import IdeaPublicacion, ImagenGaleria, PedidoAfiche

Categoria = ImagenGaleria.Categoria
CATEGORIAS_CAMPANA = {
    IdeaPublicacion.Categoria.EDUCATIVA: Categoria.EDUCACION,
    IdeaPublicacion.Categoria.MOTIVADORA: Categoria.MOTIVACION,
}


class ImagenGaleriaSerializer(serializers.ModelSerializer):
    pedido_id = serializers.IntegerField(read_only=True)
    png_url = serializers.SerializerMethodField()
    desactualizada = serializers.SerializerMethodField()

    class Meta:
        model = ImagenGaleria
        fields = (
            "id", "pedido_id", "titulo", "categoria", "mascota_nombre", "evento_titulo",
            "lista_en", "guardada_en", "png_url", "desactualizada",
        )

    def get_png_url(self, imagen):
        return reverse("galeria-png", args=[imagen.pk])

    def get_desactualizada(self, imagen):
        return bool(imagen.evento_id and imagen.ficha_evento != ficha_evento(imagen.evento))


class FiltrosGaleriaSerializer(serializers.Serializer):
    q = serializers.CharField(max_length=150, required=False, allow_blank=True)
    categoria = serializers.ChoiceField(choices=Categoria.choices, required=False)
    imagen = serializers.IntegerField(min_value=1, required=False)


class GaleriaView(APIView):
    permission_classes = [IsAuthenticated, EsAlbergue]

    def get(self, request):
        entrada = FiltrosGaleriaSerializer(data=request.query_params)
        entrada.is_valid(raise_exception=True)
        filtros = entrada.validated_data
        imagenes = ImagenGaleria.objects.filter(albergue__usuario=request.user).select_related("evento")
        if filtros.get("q"):
            consulta = filtros["q"]
            imagenes = imagenes.filter(
                Q(titulo__icontains=consulta) | Q(mascota_nombre__icontains=consulta)
                | Q(evento_titulo__icontains=consulta)
            )
        if "categoria" in filtros:
            imagenes = imagenes.filter(categoria=filtros["categoria"])
        if "imagen" in filtros:
            imagenes = imagenes.filter(pk=filtros["imagen"])
        paginacion = PageNumberPagination()
        pagina = paginacion.paginate_queryset(imagenes, request, view=self)
        return paginacion.get_paginated_response(ImagenGaleriaSerializer(pagina, many=True).data)


class GuardarImagenGaleria(APIView):
    permission_classes = [IsAuthenticated, EsAlbergue]

    @transaction.atomic
    def post(self, request, pedido_id):
        pedido = get_object_or_404(
            PedidoAfiche.objects.select_for_update(),
            pk=pedido_id, albergue__usuario=request.user, publicacion=True,
        )
        if pedido.estado != PedidoAfiche.Estado.COMPLETADO or not pedido.ruta_resultado or not pedido.completado_en:
            raise ValidationError({"detail": "La publicación todavía no tiene un PNG final."})
        if not almacenamiento_afiches().exists(pedido.ruta_resultado):
            raise NotFound("El PNG final de la publicación no está disponible.")

        datos = pedido.datos_afiche
        mascota = datos.get("mascota", {}).get("nombre", "")
        evento = datos.get("evento", {})
        campana = datos.get("campana", {})
        categoria = (
            Categoria.EVENTOS if pedido.tipo == PedidoAfiche.Tipo.EVENTO
            else CATEGORIAS_CAMPANA.get(campana.get("categoria"), Categoria.ADOPCION)
        )
        titulo = (
            pedido.texto_publicacion.get("titulo") or mascota or evento.get("titulo")
            or campana.get("titulo") or "Publicación de Petly"
        )
        # Los PNG se identifican por pedido y reserva. Su ruta sobrevive al borrado del pedido.
        imagen, creada = ImagenGaleria.objects.get_or_create(
            albergue_id=pedido.albergue_id, version_id=pedido.pk,
            defaults={
                "pedido": pedido, "evento_id": pedido.evento_id, "categoria": categoria,
                "titulo": titulo, "mascota_nombre": mascota, "evento_titulo": evento.get("titulo", ""),
                "ficha_evento": evento, "ruta_png": pedido.ruta_resultado, "lista_en": pedido.completado_en,
            },
        )
        return Response(ImagenGaleriaSerializer(imagen).data, status=201 if creada else 200)


class QuitarImagenGaleria(APIView):
    permission_classes = [IsAuthenticated, EsAlbergue]

    def delete(self, request, imagen_id):
        imagen = get_object_or_404(ImagenGaleria, pk=imagen_id, albergue__usuario=request.user)
        imagen.delete()
        return Response(status=204)


class PngGaleria(APIView):
    permission_classes = [IsAuthenticated, EsAlbergue]

    def get(self, request, imagen_id):
        imagen = get_object_or_404(ImagenGaleria, pk=imagen_id, albergue__usuario=request.user)
        try:
            contenido = almacenamiento_afiches().open(imagen.ruta_png, "rb")
        except FileNotFoundError as exc:
            raise NotFound("La imagen guardada no está disponible.") from exc
        return FileResponse(
            contenido, content_type="image/png", filename=f"petly-publicacion-{imagen.version_id}.png",
            headers={"Cache-Control": "private, no-store"},
        )
