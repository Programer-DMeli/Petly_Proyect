"""URLs de albergues (US-46)."""
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import AlbergueViewSet
from .chatbot import RespuestaAutomaticaChatbotViewSet
from .metricas import ConversionAlbergueView, PermanenciaAlbergueView
from .altas import AltasAlberguesAdminView, AltasPendientesAdminView, FotoAltaAlbergueView, MiAltaAlbergueView, RevisarAltaAlbergueView

router = DefaultRouter()
router.register(r"respuestas-chatbot", RespuestaAutomaticaChatbotViewSet, basename="respuesta-chatbot")
router.register(r"", AlbergueViewSet, basename="albergue")

urlpatterns = [
    path("mi-solicitud-alta/", MiAltaAlbergueView.as_view(), name="mi-alta-albergue"),
    path("solicitudes-alta/", AltasAlberguesAdminView.as_view(), name="altas-albergues-admin"),
    path("solicitudes-alta/pendientes/", AltasPendientesAdminView.as_view(), name="altas-albergues-pendientes"),
    path("solicitudes-alta/<int:pk>/", RevisarAltaAlbergueView.as_view(), name="revisar-alta-albergue"),
    path("solicitudes-alta/<int:pk>/foto/", FotoAltaAlbergueView.as_view(), name="foto-alta-albergue"),
    path("mi-perfil/metricas/permanencia/", PermanenciaAlbergueView.as_view(), name="albergue-metrica-permanencia"),
    path("mi-perfil/metricas/conversion/", ConversionAlbergueView.as_view(), name="albergue-metrica-conversion"),
    path("", include(router.urls)),
]
