import PesosCompatibilidad from '../components/PesosCompatibilidad';
import GaleriaPage from '../features/albergue/perfil/pages/GaleriaPage';
import PublicacionesPage from '../features/albergue/perfil/pages/PublicacionesPage';
import EventosPage from '../features/albergue/perfil/pages/EventosPage';
import EventosAdoptantePage from '../features/adoptante/solicitudes/pages/EventosAdoptantePage';
import NecesidadesPage from '../features/albergue/perfil/pages/NecesidadesPage';
import NecesidadesAdoptantePage from '../features/adoptante/solicitudes/pages/NecesidadesAdoptantePage';
import FavoritosPage from '../features/adoptante/catalogo/pages/FavoritosPage';
import DisponibilidadPage from '../features/adoptante/perfil/pages/DisponibilidadPage';
import { createBrowserRouter, replace } from 'react-router-dom';
import App from '../App';
import AdoptanteLayout from '../layouts/AdoptanteLayout';
import AlbergueLayout from '../layouts/AlbergueLayout';
import AdminLayout from '../layouts/AdminLayout';
import AltaAlberguePage from '../features/adoptante/perfil/pages/AltaAlberguePage';
import { rutaAltaAlbergue } from '../features/albergue/perfil/altaAlbergue';
import RevisarAltasAlberguesPage from '../features/administracion/albergues/pages/RevisarAltasAlberguesPage';
import InicioAdminPage from '../features/administracion/inicio/InicioAdminPage';
import ProtectedRoute from './ProtectedRoute';
import HomePage from '../features/auth/pages/HomePage';
import LoginPage from '../features/auth/pages/LoginPage';
import AccesoPage from '../features/auth/pages/AccesoPage';
import RecuperacionPage from '../features/auth/pages/RecuperacionPage';
import AutorizacionesPage from '../features/adoptante/perfil/pages/AutorizacionesPage';
import ElegirAlbergue from '../features/adoptante/elegir-albergue/ElegirAlbergue';
import CatalogoAlbergue from '../features/adoptante/elegir-albergue/CatalogoAlbergue';
import { rutaElegirAlbergue } from '../features/adoptante/elegir-albergue/rutas';
import CatalogoPage from '../features/adoptante/catalogo/pages/CatalogoPage';
import CuestionarioPage from '../features/adoptante/perfil/pages/CuestionarioPage';
import FormularioAdopcionPage from '../features/adoptante/solicitudes/pages/FormularioAdopcionPage';
import SeguimientoSolicitudPage from '../features/adoptante/solicitudes/pages/SeguimientoSolicitudPage';
import ReportesPostAdopcionPage from '../features/adoptante/solicitudes/pages/ReportesPostAdopcionPage';
import CasosExitoPage from '../features/adoptante/solicitudes/pages/CasosExitoPage';
import SolicitudesAdoptantePage from '../features/adoptante/solicitudes/pages/SolicitudesAdoptantePage';
import ShelterIndexPage from '../features/albergue/perfil/pages/ShelterIndexPage';
import MascotasPanel from '../features/albergue/perfil/pages/MascotasPanel';
import RegistrarMascotaPage from '../features/albergue/perfil/pages/RegistrarMascotaPage';
import SolicitudesPage from '../features/albergue/perfil/pages/SolicitudesPage';
import SeguimientosPage from '../features/albergue/perfil/pages/SeguimientosPage';
import RespuestasChatbotPage from '../features/albergue/perfil/pages/RespuestasChatbotPage';
import AlberguesAdminPage from '../features/administracion/albergues/pages/AlberguesAdminPage';
import VerificacionKycPage from '../features/adoptante/perfil/pages/VerificacionKycPage';
import PreferenciasNotificacionPage from '../features/adoptante/perfil/pages/PreferenciasNotificacionPage';
import VerificacionesKycAdminPage from '../features/administracion/kyc/pages/VerificacionesKycAdminPage';
import ChatDirectoPage from '../features/shared/ChatDirectoPage';
import RevisionCasosExitoPage from '../features/shared/RevisionCasosExitoPage';
import HistoriasExitoPublicasPage from '../features/shared/HistoriasExitoPublicasPage';
import GestionTestimoniosPage from '../features/albergue/perfil/pages/GestionTestimoniosPage';
import PerfilAlberguePage from '../features/shared/PerfilAlberguePage';
import AnaliticaAdopcionesPage from '../features/administracion/analitica/pages/AnaliticaAdopcionesPage';
import RolesUsuariosPage from '../features/administracion/usuarios/pages/RolesUsuariosPage';
import AuditoriaPage from '../features/administracion/auditoria/pages/AuditoriaPage';
import ConfiguracionGlobalPage from '../features/administracion/configuracion/pages/ConfiguracionGlobalPage';
import PrivacidadPage from '../features/adoptante/perfil/pages/PrivacidadPage';
import CuentaEliminadaPage from '../features/adoptante/perfil/pages/CuentaEliminadaPage';
import GuiaAdopcionPage from '../features/adoptante/perfil/guia/GuiaAdopcionPage';
import { guidePath, steps } from '../features/adoptante/perfil/guia/guiaAdopcion';

/**
 * Rutas de Petly web. Estructura prevista según PLANNING v2 §9.2:
 *
 * - Sprint 1 React: áreas ADOPTANTE, ALBERGUE y ADMIN.
 * - Spring autentica todos los roles; Django gestiona recursos administrativos.
 *
 * Las páginas consumen APIs reales y validan acceso por rol.
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'sobre-petly', loader: () => replace('/') },
      { path: 'conoce-petly', loader: () => replace('/') },
      { path: 'historias-exito', element: <HistoriasExitoPublicasPage /> },
      { path: 'albergues/:albergueId', element: <PerfilAlberguePage /> },
      { path: 'acceso', element: <LoginPage /> },
      { path: 'registro', element: <AccesoPage register /> },
      { path: 'recuperacion', element: <RecuperacionPage /> },
      { path: 'cuenta-eliminada', element: <CuentaEliminadaPage /> },
      { path: rutaElegirAlbergue, element: <ProtectedRoute role="ADOPTANTE"><ElegirAlbergue /></ProtectedRoute> },
      { path: rutaAltaAlbergue, element: <ProtectedRoute role="ADOPTANTE"><AltaAlberguePage /></ProtectedRoute> },
      {
        path: 'adoptante',
        element: (
          <ProtectedRoute role="ADOPTANTE">
            <AdoptanteLayout />
          </ProtectedRoute>
        ),
        children: [
          { index: true, element: <CatalogoPage /> },
          { path: 'eventos', element: <EventosAdoptantePage /> },
          { path: 'necesidades', element: <NecesidadesAdoptantePage /> },
          { path: 'favoritos', element: <FavoritosPage /> },
          { path: 'albergue/:albergueId', element: <CatalogoAlbergue /> },
          { path: 'catalogo', element: <CatalogoPage /> },
          { path: 'catalogo/:id', loader: () => replace('/adoptante/catalogo') },
          { path: 'catalogo/:id/solicitud', element: <FormularioAdopcionPage /> },
          {
            path: 'mi-perfil',
            element: <GuiaAdopcionPage />,
            children: [
              { path: 'cuestionario', element: <CuestionarioPage /> },
              { path: 'verificacion-identidad', element: <VerificacionKycPage /> },
              { path: 'autorizaciones', element: <AutorizacionesPage /> },
              { path: 'disponibilidad', element: <DisponibilidadPage /> },
              { path: 'preferencias-notificacion', element: <PreferenciasNotificacionPage /> },
              { path: 'privacidad', element: <PrivacidadPage /> },
            ],
          },
          ...steps.map(({ id }) => ({ path: id, loader: () => replace(`${guidePath}/${id}`) })),
          { path: 'solicitudes', element: <SolicitudesAdoptantePage /> },
          { path: 'solicitudes/:solicitudId', element: <SeguimientoSolicitudPage /> },
          { path: 'seguimientos-postadopcion', element: <ReportesPostAdopcionPage /> },
          { path: 'casos-exito', element: <CasosExitoPage /> },
          { path: 'mensajes/:id?', element: <ChatDirectoPage role="ADOPTANTE" /> },
        ],
      },
      {
        path: 'albergue',
        element: (
          <ProtectedRoute role="ALBERGUE">
            <AlbergueLayout />
          </ProtectedRoute>
        ),
        children: [
          { index: true, element: <ShelterIndexPage /> },
          { path: 'perfil', element: <PerfilAlberguePage gestion /> },
          { path: 'mascotas', element: <MascotasPanel /> },
          { path: 'registrar-mascota', element: <RegistrarMascotaPage /> },
          { path: 'mascotas/:mascotaId/editar', element: <RegistrarMascotaPage /> },
          { path: 'solicitudes', element: <SolicitudesPage /> },
          { path: 'seguimientos', element: <SeguimientosPage /> },
          { path: 'respuestas-chatbot', element: <RespuestasChatbotPage /> },
          { path: 'casos-exito', element: <RevisionCasosExitoPage role="ALBERGUE" /> },
          { path: 'testimonios', element: <GestionTestimoniosPage /> },
          { path: 'mensajes/:id?', element: <ChatDirectoPage role="ALBERGUE" /> },
          { path: 'eventos', element: <EventosPage /> },
          { path: 'publicaciones', element: <PublicacionesPage /> },
          { path: 'galeria', element: <GaleriaPage /> },
          { path: 'necesidades', element: <NecesidadesPage gestionar /> },
        ],
      },
      {
        path: 'administracion',
        element: (
          <ProtectedRoute role="ADMIN">
            <AdminLayout />
          </ProtectedRoute>
        ),
        children: [
          { path: 'configuracion-global', element: <ConfiguracionGlobalPage /> },
          { index: true, element: <InicioAdminPage /> },
          { path: 'analitica/adopciones', element: <AnaliticaAdopcionesPage /> },
          { path: 'usuarios', element: <RolesUsuariosPage /> },
          { path: 'auditoria', element: <AuditoriaPage /> },
          { path: 'albergues', element: <AlberguesAdminPage /> },
          { path: 'albergues/solicitudes-alta', element: <RevisarAltasAlberguesPage /> },
          { path: 'compatibilidad', element: <PesosCompatibilidad /> },
          { path: 'verificaciones-kyc', element: <VerificacionesKycAdminPage /> },
          { path: 'casos-exito', element: <RevisionCasosExitoPage role="ADMIN" /> },
        ],
      },
      { path: '*', element: <HomePage /> },
    ],
  },
]);
