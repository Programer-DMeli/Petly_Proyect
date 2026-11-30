import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { logoutSession, roleHome, type Role, type Session } from '../services/session';
import NotificacionesMenu from './NotificacionesMenu';
import PetlyIcon, { type PetlyIconName } from './PetlyIcon';
import { getShelterSection, isShelterHome, mascotasRegistradasPath, registrarMascotaPath, shelterProfilePath } from '../features/albergue/perfil/shelterHomeRoute';
import { MensajesNoLeidosContext } from '../services/mensajesNoLeidos';
import { rutaElegirAlbergue, rutaPerfilPublicoAlbergue } from '../features/adoptante/elegir-albergue/rutas';
import { albergueElegido } from '../features/adoptante/elegir-albergue/seleccion';
import { guidePath } from '../features/adoptante/perfil/guia/guiaAdopcion';

type Item = { label: string; to: string };
type Group = { label: string; items: Item[] };
const groups: Record<Role, Group[]> = {
  ADOPTANTE: [
    {
      label: 'Mi adopción',
      items: [
        {
          label: 'Mis solicitudes',
          to: '/adoptante/solicitudes',
        },
        { label: 'Mensajes', to: '/adoptante/mensajes' },
        {
          label: 'Seguimiento postadopción',
          to: '/adoptante/seguimientos-postadopcion',
        },
        {
          label: 'Mi historia de adopción',
          to: '/adoptante/casos-exito',
        },
        {
          label: 'Favoritos',
          to: '/adoptante/favoritos',
        },
        {
          label: 'Eventos',
          to: '/adoptante/eventos',
        },
        {
          label: 'Necesidades',
          to: '/adoptante/necesidades',
        },
      ],
    },
    {
      label: 'Mi perfil',
      items: [{ label: 'Mi perfil', to: guidePath }],
    },
  ],
  ALBERGUE: [
    {
      label: 'Mi albergue',
      items: [
        { label: 'Perfil del albergue', to: shelterProfilePath },
        { label: 'Preparar Publicaciones', to: '/albergue/publicaciones' },
        { label: 'Mi galería', to: '/albergue/galeria' },
        {
          label: 'Respuestas del chatbot',
          to: '/albergue/respuestas-chatbot',
        },
      ],
    },
    {
      label: 'Adopciones',
      items: [
        {
          label: 'Mascotas registradas',
          to: mascotasRegistradasPath,
        },
        {
          label: 'Registrar mascota',
          to: registrarMascotaPath,
        },
        {
          label: 'Solicitudes',
          to: '/albergue/solicitudes',
        },
        { label: 'Mensajes', to: '/albergue/mensajes' },
        {
          label: 'Perfiles autorizados',
          to: '/albergue?seccion=perfiles',
        },
        {
          label: 'Seguimiento',
          to: '/albergue/seguimientos',
        },
        {
          label: 'Revisar historias de adopción',
          to: '/albergue/casos-exito',
        },
      ],
    },
    {
      label: 'Comunidad',
      items: [
        {
          label: 'Testimonios destacados',
          to: '/albergue/testimonios',
        },
        {
          label: 'Eventos',
          to: '/albergue/eventos',
        },
        {
          label: 'Necesidades y donaciones',
          to: '/albergue/necesidades',
        },
      ],
    },
  ],
  ADMIN: [
    {
      label: 'Gestión',
      items: [
        { label: 'Albergues y responsables', to: '/administracion/albergues' },
        {
          label: 'Roles y cuentas',
          to: '/administracion/usuarios',
        },
        {
          label: 'Registro de actividad',
          to: '/administracion/auditoria',
        },
        {
          label: 'Analítica de adopciones',
          to: '/administracion/analitica/adopciones',
        },
        {
          label: 'Revisión de identidad',
          to: '/administracion/verificaciones-kyc',
        },
        {
          label: 'Revisión de historias',
          to: '/administracion/casos-exito',
        },
      ],
    },
    {
      label: 'Configuración',
      items: [
        {
          label: 'Configurar pesos de compatibilidad',
          to: '/administracion/compatibilidad',
        },
        {
          label: 'Configuración global',
          to: '/administracion/configuracion-global',
        },
      ],
    },
  ],
};
const labels: Record<Role, string> = {
  ADOPTANTE: 'Espacio del adoptante',
  ALBERGUE: 'Espacio del albergue',
  ADMIN: 'Administración',
};
const shelterIcons: Record<string, PetlyIconName> = {
  [shelterProfilePath]: 'building',
  '/albergue/respuestas-chatbot': 'sparkle',
  [mascotasRegistradasPath]: 'paw',
  [registrarMascotaPath]: 'clipboard',
  '/albergue/solicitudes': 'file',
  '/albergue/mensajes': 'message',
  '/albergue?seccion=perfiles': 'shield',
  '/albergue/seguimientos': 'calendar',
  '/albergue/casos-exito': 'heart',
  '/albergue/testimonios': 'heart',
  '/albergue/eventos': 'calendar',
  '/albergue/publicaciones': 'file',
  '/albergue/galeria': 'camera',
  '/albergue/necesidades': 'gift',
};
const shelterLabels: Record<string, string> = {
  '/albergue/seguimientos': 'Seguimiento posadopción',
  '/albergue/eventos': 'Eventos de adopción',
};

const adopterIcons: Record<string, PetlyIconName> = {
  '/adoptante/solicitudes': 'file',
  '/adoptante/mensajes': 'message',
  '/adoptante/seguimientos-postadopcion': 'pulse',
  '/adoptante/casos-exito': 'book',
  '/adoptante/favoritos': 'heart',
  '/adoptante/eventos': 'calendar',
  '/adoptante/necesidades': 'gift',
  [guidePath]: 'paw',
};

const adminIcons: Record<string, PetlyIconName> = {
  '/administracion/albergues': 'building',
  '/administracion/usuarios': 'shield',
  '/administracion/auditoria': 'clipboard',
  '/administracion/analitica/adopciones': 'pulse',
  '/administracion/verificaciones-kyc': 'check',
  '/administracion/casos-exito': 'book',
  '/administracion/compatibilidad': 'ruler',
  '/administracion/configuracion-global': 'file',
};

export default function WorkspaceHeader({
  session, historiasPendientes = null,
}: {
  session: Session | null;
  historiasPendientes?: number | null;
}) {
  const mensajesNoLeidos = useContext(MensajesNoLeidosContext);
  const [logoutError, setLogoutError] = useState('');
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const role = session?.identity.rol;
  const shelterWorkspace = role === 'ALBERGUE';
  const adopterWorkspace = role === 'ADOPTANTE';
  const adminWorkspace = role === 'ADMIN';
  const currentPath = location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const icons = shelterWorkspace ? shelterIcons : adminWorkspace ? adminIcons : adopterIcons;
  const sidebarLabel = shelterWorkspace ? 'Navegación del albergue'
    : adminWorkspace ? 'Navegación de administración'
    : adopterWorkspace ? 'Navegación del adoptante' : 'Navegación pública';
  const matchesPath = (path: string) => currentPath === path || currentPath.startsWith(`${path}/`);
  const home = role ? roleHome(role) : '/';
  const catalogoAlbergue = adopterWorkspace && matchesPath('/adoptante/albergue');
  const puedeCambiarAlbergue = adopterWorkspace;
  const elegido = role === 'ADOPTANTE' && session ? albergueElegido(session.identity.id) : null;
  const perfilElegido = elegido ? rutaPerfilPublicoAlbergue(elegido) : null;
  const sidebarHomeCurrent = shelterWorkspace
    ? isShelterHome(location.pathname, location.search)
    : adminWorkspace ? currentPath === home
      : matchesPath(home) || catalogoAlbergue || (adopterWorkspace && currentPath === '/adoptante');
  const homeLabel = adminWorkspace ? 'Inicio'
    : adopterWorkspace ? 'Explorar mascotas' : 'Inicio';
  const homeIcon = adopterWorkspace ? 'paw' : 'home';
  const catalogOverview = adopterWorkspace && (currentPath === '/adoptante' || currentPath === home);

  useLayoutEffect(() => {
    setOpen(null);
    setMobile(false);
  }, [location.key]);
  useLayoutEffect(() => {
    const nav = sidebarRef.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current || !nav.clientHeight) return;
    const viewport = nav.getBoundingClientRect();
    const option = current.getBoundingClientRect();
    const inset = (adopterWorkspace || adminWorkspace) ? parseFloat(getComputedStyle(nav).scrollPaddingTop) : 0;
    if (option.top < viewport.top + inset) nav.scrollTop += option.top - viewport.top - (inset || 6);
    else if (option.bottom > viewport.bottom - inset) nav.scrollTop += option.bottom - viewport.bottom + (inset || 6);
  }, [location.key, mobile, adopterWorkspace, adminWorkspace]);
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(null);
        setMobile(false);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (open) {
          setOpen(null);
          trigger.current?.focus();
        } else if (mobile) {
          setMobile(false);
          ref.current?.querySelector<HTMLButtonElement>('.workspace-mobile-toggle')?.focus();
        }
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, mobile]);
  function toggle(name: string, button: HTMLButtonElement) {
    trigger.current = button;
    setOpen(current => (current === name ? null : name));
    setMobile(false);
  }
  function isShelterItemCurrent(to: string) {
    const [path, query] = to.split('?');
    if (query) return currentPath === home && location.search !== '' &&
      new URLSearchParams(location.search).has('seccion') &&
      getShelterSection(location.search) === new URLSearchParams(query).get('seccion');
    return matchesPath(path) ||
      (to === mascotasRegistradasPath && currentPath === home && getShelterSection(location.search) === 'mascotas');
  }
  function closeSidebar(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!mobile || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    setMobile(false);
    document.getElementById('contenido-principal')?.focus({ preventScroll: true });
  }
  return (
    <header
      className="workspace-header"
      ref={ref}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          setOpen(null);
          setMobile(false);
        }
      }}
    >
      <div className="workspace-header__inner">
        <div className="workspace-header__navigation">
          <Link to={home} className="workspace-brand" aria-label="Petly, ir al inicio">
            <strong className="shelter-brand">
              <PetlyIcon name="paw" /> Petly
            </strong>
            {role && <span>{labels[role]}</span>}
          </Link>
          <button
            type="button"
            className="workspace-mobile-toggle"
            aria-label={mobile ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
            aria-expanded={mobile}
            aria-controls="workspace-navigation"
            onClick={event => {
              trigger.current = event.currentTarget;
              setMobile(!mobile);
              setOpen(null);
            }}
            onKeyDown={event => {
              if (event.key !== 'ArrowDown') return;
              event.preventDefault();
              setMobile(true);
              setOpen(null);
              requestAnimationFrame(() => {
                const nav = sidebarRef.current;
                const current = nav?.querySelector<HTMLAnchorElement>('[aria-current="page"]');
                (current ?? nav?.querySelector<HTMLAnchorElement>('a'))?.focus();
              });
            }}
          >
            <span aria-hidden="true">☰</span> Menú
          </button>
          <nav ref={sidebarRef} id="workspace-navigation" className={`shelter-sidebar${mobile ? ' is-open' : ''}`}
            aria-label={sidebarLabel}>
            {catalogOverview && (
              <a className="adopter-catalog-start" href="#contenido-principal">
                <PetlyIcon name="home" /> <span>Inicio</span>
              </a>
            )}
            <Link to={home} aria-current={sidebarHomeCurrent ? 'page' : undefined}
              onClick={closeSidebar}>
              <PetlyIcon name={homeIcon} />
              <span>{homeLabel}</span>
            </Link>
            {adopterWorkspace && <div className="shelter-sidebar__group" role="group" aria-label="Mi albergue">
              <p aria-hidden="true">Mi albergue</p>
              <Link to={perfilElegido ?? `${rutaElegirAlbergue}#albergues-disponibles`}
                aria-current={currentPath === perfilElegido ? 'page' : undefined} onClick={closeSidebar}>
                <PetlyIcon name="building" /> <span>Ver perfil público del albergue</span>
              </Link>
            </div>}
            {role ? groups[role].map(group => (
              <div className="shelter-sidebar__group" key={group.label} role="group" aria-label={group.label}>
                <p aria-hidden="true">{group.label}</p>
                {group.items.map(item => {
                  const mensajes = item.to === '/albergue/mensajes' || item.to === '/adoptante/mensajes';
                  const count = mensajes ? mensajesNoLeidos
                    : item.to === '/albergue/casos-exito' ? historiasPendientes : null;
                  const badge = count !== null && count > 0;
                  return (
                    <Link key={item.to} to={item.to}
                      aria-current={(shelterWorkspace ? isShelterItemCurrent(item.to) : matchesPath(item.to)) ? 'page' : undefined}
                      aria-description={badge ? `${count} ${mensajes ? 'sin leer' :
                        count === 1 ? 'pendiente de revisión' : 'pendientes de revisión'}` : undefined}
                      onClick={closeSidebar}>
                      <PetlyIcon name={icons[item.to] ?? 'file'} />
                      <span>{shelterLabels[item.to] ?? item.label}</span>
                      {badge && <span className="shelter-sidebar__count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
                    </Link>
                  );
                })}
              </div>
            )) : (
              <>
                <Link to="/historias-exito" aria-current={matchesPath('/historias-exito') ? 'page' : undefined}
                  onClick={closeSidebar}>
                  <PetlyIcon name="book" /> <span>Historias de adopción</span>
                </Link>
                <Link to="/acceso" onClick={closeSidebar}>
                  <PetlyIcon name="paw" /> <span>Adopta</span>
                </Link>
              </>
            )}
            {catalogOverview && (
              <div className="adopter-catalog-help">
                <Link
                  to={{ pathname: currentPath, search: location.search, hash: '#ayuda-adopcion-titulo' }}
                  onClick={closeSidebar}
                >
                  <PetlyIcon name="info" /> <span>Ayuda para adoptar</span>
                </Link>
              </div>
            )}
          </nav>
        </div>
        {session && (
          <div className="workspace-header__tools">
            {role && (
              <NotificacionesMenu
                key={`${role}:${session.identity.id}:${session.generation}`}
                role={role}
                open={open === 'avisos'}
                onToggle={button => toggle('avisos', button)}
                compact
              />
            )}
            <div className="workspace-account workspace-dropdown">
              <button
                type="button"
                className="workspace-account__trigger"
                aria-label="Abrir menú de usuario"
                aria-expanded={open === 'cuenta'}
                aria-controls="workspace-account-menu"
                onClick={event => toggle('cuenta', event.currentTarget)}
              >
                <span className="workspace-avatar" aria-hidden="true">
                  {session.identity.correo.slice(0, 1).toUpperCase()}
                </span>
                <span className="workspace-account__label">Mi cuenta</span>
                <span className="nav-chevron" aria-hidden="true" />
              </button>
              {open === 'cuenta' && (
                <div id="workspace-account-menu" className="workspace-menu workspace-menu--account">
                  <p>Sesión iniciada como</p>
                  <strong className="workspace-account__email">{session.identity.correo}</strong>
                  <span className="badge">{labels[session.identity.rol]}</span>
                  {shelterWorkspace && <Link
                    to={shelterProfilePath}
                    aria-current={isShelterItemCurrent(shelterProfilePath) ? 'page' : undefined}
                    onClick={event => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      setOpen(null);
                      document.getElementById('contenido-principal')?.focus({ preventScroll: true });
                    }}
                  >
                    <PetlyIcon name="building" /> Perfil del albergue
                  </Link>}
                  {puedeCambiarAlbergue && <Link to={rutaElegirAlbergue} onClick={() => setOpen(null)}>
                    <PetlyIcon name="building" /> Cambiar albergue
                  </Link>}
                  <button
                    type="button"
                    disabled={logoutBusy}
                    onClick={() => {
                      setLogoutBusy(true);
                      setLogoutError('');
                      void logoutSession().then(() => navigate('/acceso'))
                        .catch(() => setLogoutError('No se pudo cerrar la sesión. Intenta nuevamente.'))
                        .finally(() => setLogoutBusy(false));
                    }}
                  >
                    Cerrar sesión <span aria-hidden="true">↗</span>
                  </button>
                  {logoutError && <p role="alert">{logoutError}</p>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
