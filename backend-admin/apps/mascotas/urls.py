"""URLs de mascotas (US-11, US-13)."""
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .afiches import (
    ConsultarPedidoAfiche, CrearPedidoAfiche, EntregarPedidoAfiche, FondoPedidoAfiche,
    GenerarTextoPublicacion, PublicacionesView, PngEventoPublicado, ProgramarPublicacion,
    RegenerarPublicacion, TomarPedidoAfiche,
)
from .views import DatosCompatibilidadView, MascotaViewSet
from .galeria import GaleriaView, GuardarImagenGaleria, PngGaleria, QuitarImagenGaleria
from .marketing import IdeasPublicacion, AprobarIdeaPublicacion

router = DefaultRouter()
router.register(r"", MascotaViewSet, basename="mascota")

urlpatterns = [
    path("datos-compatibilidad/", DatosCompatibilidadView.as_view(), name="datos_compatibilidad"),
    path("<int:mascota_id>/afiches/", CrearPedidoAfiche.as_view(), name="afiche-crear"),
    path("afiches/<int:pedido_id>/", ConsultarPedidoAfiche.as_view(), name="afiche-consultar"),
    path("afiches/<int:pedido_id>/fondo/", FondoPedidoAfiche.as_view(), name="afiche-fondo"),
    path("afiches/<int:pedido_id>/png/", FondoPedidoAfiche.as_view(publicacion=True), name="afiche-png"),
    path("afiches/<int:pedido_id>/galeria/", GuardarImagenGaleria.as_view(), name="galeria-guardar"),
    path("galeria/", GaleriaView.as_view(), name="galeria-listar"),
    path("galeria/<int:imagen_id>/", QuitarImagenGaleria.as_view(), name="galeria-quitar"),
    path("galeria/<int:imagen_id>/png/", PngGaleria.as_view(), name="galeria-png"),
    path("afiches/<int:pedido_id>/regenerar/", RegenerarPublicacion.as_view(), name="afiche-regenerar"),
    path("afiches/<int:pedido_id>/programar/", ProgramarPublicacion.as_view(), name="afiche-programar"),
    path("afiches/eventos/<int:pedido_id>/png/", PngEventoPublicado.as_view(), name="afiche-evento-png"),
    path("publicaciones/", PublicacionesView.as_view(), name="publicaciones"),
    path("publicaciones/ideas/", IdeasPublicacion.as_view(), name="publicaciones-ideas"),
    path("publicaciones/ideas/<int:idea_id>/aprobar/", AprobarIdeaPublicacion.as_view(), name="publicaciones-aprobar-idea"),
    path("interno/afiches/tomar/", TomarPedidoAfiche.as_view(), name="afiche-tomar"),
    path("interno/afiches/<int:pedido_id>/entregar/", EntregarPedidoAfiche.as_view(), name="afiche-entregar"),
    path("interno/afiches/<int:pedido_id>/texto/", GenerarTextoPublicacion.as_view(), name="afiche-texto"),
    path("", include(router.urls)),
]
