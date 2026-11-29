import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { getSession, subscribe, getRestoreStatus, restoreSession } from './services/session';
import { conectarAvisos } from './services/avisosEnVivo';
import { ConfirmarMensajesNoLeidosContext, MensajesNoLeidosContext, useMensajesNoLeidos } from './services/mensajesNoLeidos';
import { HistoriasPendientesContext, historiasPendientesApi } from './services/historiasPendientes';
import { django } from './services/http';
import WorkspaceHeader from './components/WorkspaceHeader';
import PublicHeader from './components/PublicHeader';
import { isShelterHome } from './features/albergue/perfil/shelterHomeRoute';
import './styles/workspace.css';
import './features/albergue/perfil/shelter-dashboard.css';
import './features/albergue/perfil/shelter-workspace.css';
import './features/adoptante/inicio/adoptante-sidebar.css';

export default function App() {
  const session = useSyncExternalStore(subscribe, getSession);
  const [footerContent, setFooterContent] = useState<HTMLDivElement | null>(null);
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const isHome = pathname === '/';
  const isLanding = isHome || pathname === '/acceso';
  const isWorkspace = session && !isLanding;
  const isAdminRoute = /^\/administracion(?:\/|$)/.test(pathname);
  const adminWorkspace = session?.identity.rol === 'ADMIN' && isAdminRoute;
  const isAdopterRoute = /^\/adoptante(?:\/|$)/.test(pathname);
  const shelterWorkspace =
    session?.identity.rol === 'ALBERGUE' && /^\/albergue(?:\/|$)/.test(pathname);
  const adopterWorkspace = session?.identity.rol === 'ADOPTANTE' && isAdopterRoute;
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
  const switchLabel = isHome ? 'Ir a iniciar sesión' : 'Volver a Bienvenida';
  const restoreStatus = useSyncExternalStore(subscribe, getRestoreStatus);
  const adoptante = session?.identity.rol === 'ADOPTANTE' ? session.identity.id : null;
  useEffect(() => { void restoreSession(); }, []);
  useEffect(() => { if (adoptante) return conectarAvisos(); }, [adoptante]);
  return (
    <MensajesNoLeidosContext.Provider value={mensajesNoLeidos}>
      <HistoriasPendientesContext.Provider value={actualizarHistorias}>
        <div className={`app${isLanding ? ' app--welcome' : ''}${isWorkspace ? ' app--workspace' : ''}${shelterWorkspace ? ' app--shelter' : ''}${shelterHome ? ' app--shelter-home' : ''}${adopterWorkspace ? ' app--adoptante-sidebar' : ''}${adminWorkspace ? ' app--admin-sidebar' : ''}`}>
          <a className="skip-link" href="#contenido-principal">
            Saltar al contenido principal
          </a>
          {!isLanding && (isWorkspace ? <WorkspaceHeader session={session} shelterWorkspace={shelterWorkspace} adopterWorkspace={adopterWorkspace} adminWorkspace={adminWorkspace} historiasPendientes={totalHistorias} /> : !isAdopterRoute && !isAdminRoute && <PublicHeader />)}
          <main id="contenido-principal" tabIndex={-1} className="app__main">
            {isLanding && (
              <nav aria-label="Cambiar pantalla">
                {(['left', 'right'] as const).map(side => (
                  <Link
                    key={side}
                    className={`public-page-arrow public-page-arrow--${side}`}
                    to={isHome ? '/acceso' : '/'}
                    aria-label={switchLabel}
                    title={switchLabel}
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
                ))}
              </nav>
            )}
            {!isHome && restoreStatus === 'loading' ? <p role="status">Recuperando sesión…</p>
              : !isHome && restoreStatus === 'retry' ? (
                <section className="card">
                  <p role="alert">No se pudo comprobar tu sesión. Comprueba tu conexión e intenta nuevamente.</p>
                  <button onClick={() => void restoreSession()}>Reintentar</button>
                </section>
              ) : (
                <ConfirmarMensajesNoLeidosContext.Provider value={confirmarNoLeidos}>
                  <Outlet context={footerContent} />
                </ConfirmarMensajesNoLeidosContext.Provider>
              )}
          </main>
          <footer className="app__footer">
            <div className="app__footer-content" ref={setFooterContent} />
            <strong>Petly</strong> · Adopción responsable <span aria-hidden="true"> · </span>
            <span>Cada encuentro merece una nueva oportunidad.</span>
          </footer>
          <ScrollRestoration />
        </div>
      </HistoriasPendientesContext.Provider>
    </MensajesNoLeidosContext.Provider>
  );
}
