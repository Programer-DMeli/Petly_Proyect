import { useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { accessDestination } from '../features/auth/accessDestination';
import { getSession, subscribe } from '../services/session';

export default function AdoptLink({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const session = useSyncExternalStore(subscribe, getSession);
  return (
    <Link
      className={className}
      to={session ? accessDestination(session.identity.rol, undefined) : '/acceso'}
    >
      {children}
    </Link>
  );
}
