import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { getSession, subscribe, getRestoreStatus, restoreSession } from './services/session';
import { conectarAvisos } from './services/avisosEnVivo';
import { ConfirmarMensajesNoLeidosContext, MensajesNoLeidosContext, useMensajesNoLeidos } from './services/mensajesNoLeidos';
import { HistoriasPendientesContext, historiasPendientesApi } from './services/historiasPendientes';
import { django } from './services/http';
import WorkspaceHeader from './components/WorkspaceHeader';
import PetlyIcon from './components/PetlyIcon';
import { rutaElegirAlbergue } from './features/adoptante/elegir-albergue/rutas';
import { rutaAltaAlbergue } from './features/albergue/perfil/altaAlbergue';
import { isShelterHome } from './features/albergue/perfil/shelterHomeRoute';
import './styles/workspace.css';
import './features/albergue/perfil/shelter-dashboard.css';
import './features/albergue/perfil/shelter-workspace.css';
import './features/adoptante/inicio/adoptante-sidebar.css';

export default function App() {
  const session = useSyncExternalStore(subscribe, getSession);
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const isHome = pathname === '/';
  const isLanding = isHome || pathname === '/acceso';
  const isRegister = pathname === '/registro';
  const isStories = pathname === '/historias-exito';
  const perfilPublicoAlbergue = pathname.startsWith('/albergues/');
  const altaAlbergue = pathname === rutaAltaAlbergue;
  const isPublicFlow = isLanding || isRegister || isStories
    || pathname === '/recuperacion' || pathname === '/cuenta-eliminada'
    || (perfilPublicoAlbergue && session?.identity.rol !== 'ADOPTANTE');
  const restoreStatus = useSyncExternalStore(subscribe, getRestoreStatus);
  const elegirAlbergue = pathname === rutaElegirAlbergue;
  const showSidebar = !elegirAlbergue && !isPublicFlow && !altaAlbergue
    && (session !== null || restoreStatus === 'ready');
  const adminWorkspace = showSidebar && session?.identity.rol === 'ADMIN';
  const shelterWorkspace = showSidebar && session?.identity.rol === 'ALBERGUE';
  const adopterWorkspace = showSidebar && session?.identity.rol === 'ADOPTANTE';
  const cuenta = session && (shelterWorkspace || adopterWorkspace)
    ? `${session.identity.rol}:${session.identity.id}:${session.generation}`
    : null;
  const { total: mensajesNoLeidos, confirmar: confirmarNoLeidos } = useMensajesNoLeidos(cuenta);
  const [historias, setHistorias] = useState<{ cuenta: string; total: number } | null>(null);
  const cuentaAlbergue = shelterWorkspace ? cuenta : null;
  const totalHistorias = historias?.cuenta === cuentaAlbergue ? historias.total : null;
  const revisarHistorias = pathname === '/albergue/casos-exito' || pathname === '/albergue/testimonios';
  const actualizarHistorias = useCallback((total: number) => {
    if (cuentaAlbergue) {
      setHistorias(previous => previous?.cuenta === cuentaAlbergue && previous.total === total
        ? previous : { cuenta: cuentaAlbergue, total });
    }
  }, [cuentaAlbergue]);
  useEffect(() => {
    if (!cuentaAlbergue || revisarHistorias) return;
    const controller = new AbortController();
    void django<{ count?: number } | unknown[]>(historiasPendientesApi, { signal: controller.signal })
      .then(data => {
        const total = Array.isArray(data) ? data.length : data.count;
        if (!controller.signal.aborted && typeof total === 'number' && Number.isSafeInteger(total) && total >= 0) {
          actualizarHistorias(total);
        }
      })
      .catch(() => { /* La navegación funciona aunque el contador no esté disponible. */ });
    return () => controller.abort();
  }, [actualizarHistorias, cuentaAlbergue, revisarHistorias]);
  const shelterHome = shelterWorkspace && isShelterHome(pathname, location.search);
  const cuentaConAvisosEnVivo = session && ['ADOPTANTE', 'ADMIN'].includes(session.identity.rol)
    ? `${session.identity.rol}:${session.identity.id}:${session.generation}` : null;
  useEffect(() => { void restoreSession(); }, []);
  useEffect(() => { if (cuentaConAvisosEnVivo) return conectarAvisos(); }, [cuentaConAvisosEnVivo]);
  return (
    <MensajesNoLeidosContext.Provider value={mensajesNoLeidos}>
      <HistoriasPendientesContext.Provider value={actualizarHistorias}>
        <div className={`app${elegirAlbergue ? ' app--choose-shelter' : ''}${isPublicFlow ? ' app--public-flow' : ''}${isStories ? ' app--public-stories' : ''}${isLanding ? ' app--welcome' : ''}${altaAlbergue ? ' app--alta-albergue' : ''}${showSidebar ? ' app--sidebar app--workspace' : ''}${showSidebar && !session ? ' app--public-sidebar' : ''}${shelterWorkspace ? ' app--shelter' : ''}${shelterHome ? ' app--shelter-home' : ''}${adopterWorkspace ? ' app--adoptante-sidebar' : ''}${adminWorkspace ? ' app--admin-sidebar' : ''}`}>
          <a className="skip-link" href="#contenido-principal">
            Saltar al contenido principal
          </a>
          {showSidebar && <WorkspaceHeader session={session} historiasPendientes={totalHistorias} />}
          {isPublicFlow && (
            <Link className="public-brand" to="/" aria-label="Petly, ir al inicio">
              <PetlyIcon name="paw" /> Petly
            </Link>
          )}
            {(isLanding || isStories) && (
              <nav className="public-page-nav" aria-label="Cambiar pantalla">
                {(['left', 'right'] as const).map(side => {
                  const opensStories = !isStories && (isHome ? side === 'left' : side === 'right');
                  const opensAccess = (isHome && side === 'right') || (isStories && side === 'left');
                  const label = opensAccess ? 'Ir a iniciar sesión'
                    : opensStories ? 'Historias de adopción' : 'Volver a Bienvenida';
                  return (
                    <Link
                      key={side}
                      className={`public-page-arrow public-page-arrow--${side}`}
                      to={opensAccess ? '/acceso' : opensStories ? '/historias-exito' : '/'}
                      aria-label={label}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        width="24"
                        height="24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d={side === 'left' ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'} />
                      </svg>
                    </Link>
                  );
                })}
              </nav>
            )}
          <main id="contenido-principal" tabIndex={-1} className="app__main">
            {!isHome && restoreStatus === 'loading' ? <p role="status">Recuperando sesión…</p>
              : !isHome && restoreStatus === 'retry' ? (
                <section className="card">
                  <p role="alert">No se pudo comprobar tu sesión. Comprueba tu conexión e intenta nuevamente.</p>
                  <button onClick={() => void restoreSession()}>Reintentar</button>
                </section>
              ) : (
                <ConfirmarMensajesNoLeidosContext.Provider value={confirmarNoLeidos}>
                  <Outlet />
                </ConfirmarMensajesNoLeidosContext.Provider>
              )}
          </main>
          {!altaAlbergue && <footer className="app__footer">
            <strong>Petly</strong> · Adopción responsable <span aria-hidden="true"> · </span>
            <span>Cada encuentro merece una nueva oportunidad.</span>
          </footer>}
          <ScrollRestoration />
        </div>
      </HistoriasPendientesContext.Provider>
    </MensajesNoLeidosContext.Provider>
  );
}
