import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { logoutSession, type Session } from '../services/session';
import NotificacionesMenu from './NotificacionesMenu';
import PetlyIcon, { type PetlyIconName } from './PetlyIcon';
import { getShelterSection, isShelterHome } from '../features/albergue/perfil/shelterHomeRoute';
import { MensajesNoLeidosContext } from '../services/mensajesNoLeidos';

type Item = { label: string; to: string; description: string };
type Group = { label: string; items: Item[] };
const groups: Record<string, Group[]> = {
  ADOPTANTE: [
    {
      label: 'Mi adopción',
      items: [
        {
          label: 'Enviar solicitud de adopción',
          to: '/adoptante/catalogo',
          description: 'Elige una mascota disponible y completa tu solicitud.',
        },
        {
          label: 'Mis solicitudes',
          to: '/adoptante/solicitudes',
          description: 'Consulta el estado de cada encuentro.',
        },
        { label: 'Mensajes', to: '/adoptante/mensajes', description: 'Conversa con los albergues sobre tus solicitudes.' },
        {
          label: 'Seguimiento postadopción',
          to: '/adoptante/seguimientos-postadopcion',
          description: 'Envía reportes de bienestar y fotos de tu mascota adoptada.',
        },
        {
          label: 'Mi historia de adopción',
          to: '/adoptante/casos-exito',
          description: 'Comparte tu experiencia y fotos con la comunidad.',
        },
        {
          label: 'Favoritos',
          to: '/adoptante/favoritos',
          description: 'Los compañeros que te robaron el corazón.',
        },
        {
          label: 'Eventos',
          to: '/adoptante/eventos',
          description: 'Encuentros de adopción presencial.',
        },
        {
          label: 'Necesidades',
          to: '/adoptante/necesidades',
          description: 'Conoce los apoyos que requieren los albergues.',
        },
      ],
    },
    {
      label: 'Mi perfil',
      items: [
        {
          label: 'Mi cuestionario',
          to: '/adoptante/cuestionario',
          description: 'Tu estilo de vida y convivencia.',
        },
        {
          label: 'Disponibilidad',
          to: '/adoptante/disponibilidad',
          description: 'Organiza tus horarios de visita.',
        },
        {
          label: 'Autorizaciones',
          to: '/adoptante/autorizaciones',
          description: 'Decide con quién compartir tu perfil.',
        },
        {
          label: 'Verificación de identidad',
          to: '/adoptante/verificacion-identidad',
          description: 'Consulta y gestiona tus documentos.',
        },
        {
          label: 'Notificaciones',
          to: '/adoptante/preferencias-notificacion',
          description: 'Configura avisos de nuevas mascotas y canales de alerta.',
        },
        {
          label: 'Privacidad y datos',
          to: '/adoptante/privacidad',
          description: 'Descarga tus datos o solicita la baja de tu cuenta.',
        },
      ],
    },
  ],
  ALBERGUE: [
    {
      label: 'Mi albergue',
      items: [
        {
          label: 'Datos del albergue',
          to: '/albergue?seccion=datos',
          description: 'Información institucional y contacto.',
        },
        {
          label: 'Infraestructura',
          to: '/albergue?seccion=infraestructura',
          description: 'Organiza tus áreas y capacidad.',
        },
        {
          label: 'Respuestas del chatbot',
          to: '/albergue/respuestas-chatbot',
          description: 'Configura respuestas para preguntas frecuentes sobre tu albergue.',
        },
      ],
    },
    {
      label: 'Adopciones',
      items: [
        {
          label: 'Mascotas registradas',
          to: '/albergue/mascotas',
          description: 'Fotografías, fichas y afiches.',
        },
        {
          label: 'Solicitudes',
          to: '/albergue/solicitudes',
          description: 'Acompaña y evalúa cada postulación.',
        },
        { label: 'Mensajes', to: '/albergue/mensajes', description: 'Responde a las consultas de las personas postulantes.' },
        {
          label: 'Perfiles autorizados',
          to: '/albergue?seccion=perfiles',
          description: 'Consulta información con consentimiento.',
        },
        {
          label: 'Seguimiento',
          to: '/albergue/seguimientos',
          description: 'Programa visitas y revisa reportes de adaptación',
        },
        {
          label: 'Revisar historias de adopción',
          to: '/albergue/casos-exito',
          description: 'Revisa historias y fotos de tus adopciones entregadas.',
        },
      ],
    },
    {
      label: 'Comunidad',
      items: [
        {
          label: 'Reseñas recibidas',
          to: '/albergue/resenas',
          description: 'Responde a las opiniones y modera su visibilidad pública.',
        },
        {
          label: 'Testimonios destacados',
          to: '/albergue/testimonios',
          description: 'Revisa historias recibidas y destaca las aprobadas en tu perfil público.',
        },
        {
          label: 'Eventos',
          to: '/albergue/eventos',
          description: 'Publica y organiza encuentros.',
        },
        {
          label: 'Necesidades y donaciones',
          to: '/albergue/necesidades',
          description: 'Publica necesidades y registra aportes recibidos.',
        },
      ],
    },
  ],
  ADMIN: [
    {
      label: 'Gestión',
      items: [
        {
          label: 'Roles y cuentas',
          to: '/administracion/usuarios',
          description: 'Administra las cuentas y sus permisos en Petly.',
        },
        {
          label: 'Registro de actividad',
          to: '/administracion/auditoria',
          description: 'Consulta acciones sensibles y su trazabilidad.',
        },
        {
          label: 'Analítica de adopciones',
          to: '/administracion/analitica/adopciones',
          description: 'Consulta las adopciones entregadas por mes y especie.',
        },
        {
          label: 'Albergues y responsables',
          to: '/administracion/albergues',
          description: 'Registro, consulta y administración.',
        },
        {
          label: 'Revisión de identidad',
          to: '/administracion/verificaciones-kyc',
          description: 'Revisa los casos y sus documentos.',
        },
        {
          label: 'Revisión de historias',
          to: '/administracion/casos-exito',
          description: 'Modera historias de adopción enviadas por la comunidad.',
        },
      ],
    },
    {
      label: 'Configuración',
      items: [
        {
          label: 'Configurar pesos de compatibilidad',
          to: '/administracion/compatibilidad',
          description: 'Ajusta los pesos de la compatibilidad.',
        },
        {
          label: 'Configuración global',
          to: '/administracion/configuracion-global',
          description: 'Consulta y actualiza los límites compartidos de Petly.',
        },
      ],
    },
  ],
};
const labels: Record<string, string> = {
  ADOPTANTE: 'Espacio del adoptante',
  ALBERGUE: 'Espacio del albergue',
  ADMIN: 'Administración',
};
const shelterIcons: Record<string, PetlyIconName> = {
  '/albergue?seccion=datos': 'file',
  '/albergue?seccion=infraestructura': 'building',
  '/albergue/respuestas-chatbot': 'sparkle',
  '/albergue/mascotas': 'paw',
  '/albergue/solicitudes': 'file',
  '/albergue/mensajes': 'message',
  '/albergue?seccion=perfiles': 'shield',
  '/albergue/seguimientos': 'calendar',
  '/albergue/casos-exito': 'heart',
  '/albergue/resenas': 'star',
  '/albergue/testimonios': 'heart',
  '/albergue/eventos': 'calendar',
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
  '/adoptante/cuestionario': 'clipboard',
  '/adoptante/disponibilidad': 'calendar',
  '/adoptante/autorizaciones': 'shield',
  '/adoptante/verificacion-identidad': 'check',
  '/adoptante/preferencias-notificacion': 'bell',
  '/adoptante/privacidad': 'shield',
};

const adminIcons: Record<string, PetlyIconName> = {
  '/administracion/usuarios': 'shield',
  '/administracion/auditoria': 'clipboard',
  '/administracion/analitica/adopciones': 'pulse',
  '/administracion/verificaciones-kyc': 'check',
  '/administracion/casos-exito': 'book',
  '/administracion/compatibilidad': 'ruler',
  '/administracion/configuracion-global': 'file',
};

export default function WorkspaceHeader({
  session, shelterWorkspace = false, adopterWorkspace = false, adminWorkspace = false, historiasPendientes = null,
}: {
  session: Session;
  shelterWorkspace?: boolean;
  adopterWorkspace?: boolean;
  adminWorkspace?: boolean;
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
  const role = session.identity.rol;
  const sidebar = shelterWorkspace || adopterWorkspace || adminWorkspace;
  const showNavigation = sidebar || role === 'ALBERGUE';
  const currentPath = location.pathname.toLowerCase().replace(/\/+$/, '');
  const icons = shelterWorkspace ? shelterIcons : adminWorkspace ? adminIcons : adopterIcons;
  const sidebarLabel = shelterWorkspace
    ? 'Navegación del albergue'
    : adminWorkspace ? 'Navegación de administración' : 'Navegación del adoptante';
  const matchesPath = (path: string) => currentPath === path || currentPath.startsWith(`${path}/`);
  const home =
    role === 'ADMIN'
      ? '/administracion/albergues'
      : role === 'ALBERGUE'
        ? '/albergue'
        : '/adoptante/catalogo';
  const sidebarHomeCurrent = shelterWorkspace
    ? isShelterHome(location.pathname, location.search)
    : matchesPath(home) || (adopterWorkspace && currentPath === '/adoptante');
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
    if (sidebar) setMobile(false);
  }
  function isShelterItemCurrent(to: string) {
    const [path, query] = to.split('?');
    if (query) return currentPath === home && location.search !== '' &&
      new URLSearchParams(location.search).has('seccion') &&
      getShelterSection(location.search) === new URLSearchParams(query).get('seccion');
    return matchesPath(path) ||
      (to === '/albergue/mascotas' && currentPath === home && getShelterSection(location.search) === 'mascotas');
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
        <Link to={home} className="workspace-brand" aria-label="Petly, ir al inicio"
          style={showNavigation ? undefined : { marginInlineEnd: 'auto' }}>
          {sidebar ? (
            <strong className="shelter-brand">
              <PetlyIcon name="paw" /> Petly
            </strong>
          ) : (
            <img src="/images/petly-logo.png" alt="Petly" />
          )}
          <span>{labels[role]}</span>
        </Link>
        {showNavigation && (
          <button
            type="button"
            className="workspace-mobile-toggle"
            aria-label={sidebar && mobile ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
            aria-expanded={mobile}
            aria-controls="workspace-navigation"
            onClick={event => {
              trigger.current = event.currentTarget;
              setMobile(!mobile);
              setOpen(null);
            }}
            onKeyDown={event => {
              if (!sidebar || event.key !== 'ArrowDown') return;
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
        )}
        {sidebar ? (
          <nav ref={sidebarRef} id="workspace-navigation" className={`shelter-sidebar${mobile ? ' is-open' : ''}`}
            aria-label={sidebarLabel}>
            <Link to={home} aria-current={sidebarHomeCurrent ? 'page' : undefined}
              onClick={closeSidebar}>
              <PetlyIcon name={shelterWorkspace ? 'home' : adminWorkspace ? 'building' : 'paw'} />
              <span>{shelterWorkspace ? 'Inicio' : adminWorkspace ? 'Albergues y responsables' : 'Explorar mascotas'}</span>
            </Link>
            {groups[role].map(group => (
              <div className="shelter-sidebar__group" key={group.label} role="group" aria-label={group.label}>
                <p aria-hidden="true">{group.label}</p>
                {group.items.filter(item => shelterWorkspace || item.to !== home).map(item => {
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
            ))}
          </nav>
        ) : showNavigation && (
          <nav
            id="workspace-navigation"
            className={`workspace-nav${mobile ? ' is-open' : ''}`}
            aria-label="Navegación principal"
          >
            <NavLink end to={home} className="workspace-nav__home">
              Inicio
            </NavLink>
            {groups[role]?.map((group, index) => (
              <div className="workspace-dropdown" key={group.label}>
                <button
                  type="button"
                  className={`workspace-nav__trigger${group.items.some(item => location.pathname + location.search === item.to) ? ' is-current' : ''}`}
                  aria-expanded={open === group.label}
                  aria-controls={`workspace-group-${index}`}
                  onClick={event => toggle(group.label, event.currentTarget)}
                  onKeyDown={event => {
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      trigger.current = event.currentTarget;
                      setOpen(group.label);
                      requestAnimationFrame(() =>
                        document
                          .querySelector<HTMLAnchorElement>(`#workspace-group-${index} a`)
                          ?.focus()
                      );
                    }
                  }}
                >
                  {group.label}
                  <span className="nav-chevron" aria-hidden="true" />
                </button>
                {open === group.label && (
                  <div id={`workspace-group-${index}`} className="workspace-menu">
                    <p>{group.label}</p>
                    {group.items.map(item => (
                      <NavLink key={item.to} to={item.to}>
                        <strong>{item.label}</strong>
                        <span>{item.description}</span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </nav>
        )}
        <div className="workspace-header__tools">
          {(role === 'ADOPTANTE' || role === 'ALBERGUE') && (
            <NotificacionesMenu
              role={role}
              open={open === 'avisos'}
              onToggle={button => toggle('avisos', button)}
              compact={sidebar}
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
                <span className="badge">{labels[role]}</span>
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
      </div>
    </header>
  );
}
