import { useEffect, useState, useSyncExternalStore } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { getSession, subscribe, getRestoreStatus, restoreSession } from './services/session';
import { conectarAvisos } from './services/avisosEnVivo';
import WorkspaceHeader from './components/WorkspaceHeader';
import PublicHeader from './components/PublicHeader';
import { isShelterHome } from './features/albergue/perfil/shelterHomeRoute';
import './styles/workspace.css';
import './features/albergue/perfil/shelter-dashboard.css';
import './features/albergue/perfil/shelter-workspace.css';

export default function App() {
  const session = useSyncExternalStore(subscribe, getSession);
  const [footerContent, setFooterContent] = useState<HTMLDivElement | null>(null);
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const isHome = pathname === '/';
  const isLanding = isHome || pathname === '/acceso';
  const isAbout = pathname === '/sobre-petly';
  const isGuide = pathname === '/conoce-petly';
  const isWorkspace = session && !isLanding && !isAbout && !isGuide;
  const shelterWorkspace =
    session?.identity.rol === 'ALBERGUE' && /^\/albergue(?:\/|$)/.test(pathname);
  const shelterHome = shelterWorkspace && isShelterHome(pathname, location.search);
  const restoreStatus = useSyncExternalStore(subscribe, getRestoreStatus);
  const adoptante = session?.identity.rol === 'ADOPTANTE' ? session.identity.id : null;
  useEffect(() => { void restoreSession(); }, []);
  useEffect(() => { if (adoptante) return conectarAvisos(); }, [adoptante]);
  return (
    <div className={`app${isLanding ? ' app--welcome' : ''}${isAbout ? ' app--landing' : ''}${isGuide ? ' app--guide' : ''}${isWorkspace ? ' app--workspace' : ''}${shelterWorkspace ? ' app--shelter' : ''}${shelterHome ? ' app--shelter-home' : ''}`}>
      <a className="skip-link" href="#contenido-principal">
        Saltar al contenido principal
      </a>
      {isWorkspace ? <WorkspaceHeader session={session} shelterWorkspace={shelterWorkspace} /> : <PublicHeader />}
      <main id="contenido-principal" tabIndex={-1} className="app__main">
        {!isHome && restoreStatus === 'loading' ? <p role="status">Recuperando sesión…</p>
          : !isHome && restoreStatus === 'retry' ? (
            <section className="card">
              <p role="alert">No se pudo comprobar tu sesión. Comprueba tu conexión e intenta nuevamente.</p>
              <button onClick={() => void restoreSession()}>Reintentar</button>
            </section>
          ) : <Outlet context={footerContent} />}
      </main>
      <footer className="app__footer">
        <div className="app__footer-content" ref={setFooterContent} />
        <strong>Petly</strong> · Adopción responsable <span aria-hidden="true"> · </span>
        <span>Cada encuentro merece una nueva oportunidad.</span>
      </footer>
      <ScrollRestoration />
    </div>
  );
}
