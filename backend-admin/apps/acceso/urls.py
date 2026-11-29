"""URLs de acceso (US-18, US-21)."""
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    AdoptanteProfileView,
    AutorizacionCheckView,
    AutorizacionViewSet,
    CustomTokenObtainPairView,
    CustomTokenRefreshView,
    LogoutView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    PostulanteViewSet,
    SolicitudAdopcionViewSet,
    UserProfileView,
    UserRegistrationView,
)
from .kyc_views import VerificacionKycViewSet
from .guia_adopcion import GuiaAdopcionView
from .dispositivos import GestionarPushView, VincularPushView
from .eventos_avisos import eventos_avisos
from .analitica import AnaliticaAdopcionesView
from .analitica_exportaciones import ExportarAnaliticaAdopcionesView
from .analitica_ranking import RankingAdopcionesView
from .inicio_admin import InicioAdminView
from .roles_internos import SincronizarRolInternoView
from .auditoria_interna import FeedEventosAuditoriaInternoView
from .privacidad import BajaDatosAdoptanteInternoView, ExportarDatosAdoptanteInternoView
from .notificaciones import FeedInternoCoincidenciasView, NotificacionViewSet
from .integracion import (
    PerfilCompartidoView,
    PerfilesCompartidosListView,
    RetiredBusinessAccessView,
)

router = DefaultRouter()
router.register("notificaciones", NotificacionViewSet, basename="notificacion")
router.register("postulantes", PostulanteViewSet, basename="postulante")
router.register("solicitudes", SolicitudAdopcionViewSet, basename="solicitud")
router.register("verificaciones-kyc", VerificacionKycViewSet, basename="verificacion-kyc")

from .fotos_hogar import FotosHogarView, FotoHogarView

urlpatterns = [
    path("guia-adopcion/", GuiaAdopcionView.as_view(), name="guia_adopcion"),
    path("notificaciones/eventos/", eventos_avisos, name="eventos_avisos"),
    path("analitica/adopciones/", AnaliticaAdopcionesView.as_view(), name="analitica_adopciones"),
    path("analitica/adopciones/exportar/", ExportarAnaliticaAdopcionesView.as_view(), name="analitica_adopciones_exportar"),
    path("analitica/adopciones/ranking/", RankingAdopcionesView.as_view(), name="analitica_adopciones_ranking"),
    path("administracion/inicio/", InicioAdminView.as_view(), name="inicio_admin"),
    path("notificaciones/dispositivos/", VincularPushView.as_view()),
    path("notificaciones/dispositivos/rotar/", GestionarPushView.as_view(), {"operacion": "rotar"}),
    path("notificaciones/dispositivos/revocar/", GestionarPushView.as_view(), {"operacion": "revocar"}),
    path("interno/notificaciones/coincidencias/", FeedInternoCoincidenciasView.as_view(), name="feed_interno_coincidencias"),
    path("interno/roles/", SincronizarRolInternoView.as_view(), name="sincronizar_rol_interno"),
    path("interno/auditoria/eventos/", FeedEventosAuditoriaInternoView.as_view(), name="feed_eventos_auditoria_interno"),
    path("interno/privacidad/exportacion/", ExportarDatosAdoptanteInternoView.as_view(), name="exportacion_privacidad_interna"),
    path("interno/privacidad/exportacion/pdf/", ExportarDatosAdoptanteInternoView.as_view(), {"formato": "pdf"}),
    path("interno/privacidad/baja/", BajaDatosAdoptanteInternoView.as_view(), name="baja_privacidad_interna"),
    path("solicitudes/<int:pk>/fotos-hogar/", FotosHogarView.as_view()),
    path("solicitudes/<int:pk>/fotos-hogar/<int:foto_id>/", FotoHogarView.as_view()),
    path("", include(router.urls)),
    path("auth/registro/", UserRegistrationView.as_view(), name="auth_registro"),
    path("auth/login/", CustomTokenObtainPairView.as_view(), name="auth_login"),
    path("auth/refresh/", CustomTokenRefreshView.as_view(), name="auth_refresh"),
    path("auth/logout/", LogoutView.as_view(), name="auth_logout"),
    path("auth/me/", UserProfileView.as_view(), name="auth_me"),
    path("auth/me/profile/", AdoptanteProfileView.as_view(), name="auth_me_profile"),
    path("mi-perfil/", AdoptanteProfileView.as_view(), name="mi_perfil_adoptante"),
    path("auth/password/reset/", PasswordResetRequestView.as_view(), name="auth_password_reset"),
    path(
        "auth/password/reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="auth_password_reset_confirm",
    ),
    path("perfiles-compartidos/", PerfilesCompartidosListView.as_view(), name="perfiles_compartidos_list"),
    path(
        "perfiles-compartidos/<int:adoptante_id>/",
        PerfilCompartidoView.as_view(),
        name="perfil_compartido_detail",
    ),
    path("interno/autorizacion/", AutorizacionCheckView.as_view(), name="autorizacion_check"),
    path("negocio/auth/registro/", RetiredBusinessAccessView.as_view(), name="retired_auth_registro"),
    path("negocio/auth/login/", RetiredBusinessAccessView.as_view(), name="retired_auth_login"),
    path("negocio/postulantes/", RetiredBusinessAccessView.as_view(), name="retired_postulantes"),
    path("negocio/solicitudes/", RetiredBusinessAccessView.as_view(), name="retired_solicitudes"),
    path(
        "negocio/interno/autorizacion/",
        RetiredBusinessAccessView.as_view(),
        name="retired_autorizacion_check",
    ),
    path("<path:unused>", RetiredBusinessAccessView.as_view()),
]
