import { useSyncExternalStore } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { getSession, subscribe, roleHome } from '../services/session';
import type { Role } from '../services/session';
import { rutaAltaAlbergue } from '../features/albergue/perfil/altaAlbergue';
export default function ProtectedRoute({ children, role }: { children: ReactNode; role: Role }) {
  const session = useSyncExternalStore(subscribe, getSession);
  const { pathname, search, hash } = useLocation();
  if (!session) {
    return <Navigate to="/acceso" state={{
      altaAlbergue: pathname.replace(/\/+$/, '').toLowerCase() === rutaAltaAlbergue,
      mascotaId: pathname.match(/^\/adoptante\/catalogo\/([1-9]\d*)\/?$/)?.[1],
      destinoCatalogoAlbergue: /^\/adoptante\/albergue\/[1-9]\d*\/?$/.test(pathname)
        ? pathname + search : undefined,
      solicitud: pathname.match(/^\/adoptante\/solicitudes\/(\d+)$/)?.[1],
      destinoAfiche: pathname === '/albergue' && new URLSearchParams(search).has('afiche')
        ? pathname + search : undefined,
      destinoSeguimiento: pathname === '/adoptante/seguimientos-postadopcion' || pathname === '/albergue/seguimientos'
        ? pathname + search + hash : undefined,
    }} replace />;
  }
  if (session.identity.rol !== role)
    return <Navigate to={roleHome(session.identity.rol)} replace />;
  return <>{children}</>;
}
