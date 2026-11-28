import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { MensajesNoLeidosContext } from '../services/mensajesNoLeidos';
import PetlyIcon from './PetlyIcon';

export default function MensajesFlotante({ espacio, inline = false }: {
  espacio: 'adoptante' | 'albergue';
  inline?: boolean;
}) {
  const total = useContext(MensajesNoLeidosContext) ?? 0;

  if (inline) return (
    <Link className="shelter-quick__link" to={`/${espacio}/mensajes`}
      aria-label={total ? `Mensajes, ${total} sin leer` : undefined}>
      <PetlyIcon name="message" />
      Mensajes {total > 0 && <span className="shelter-quick__count" aria-hidden="true">{total > 99 ? '99+' : total}</span>}
    </Link>
  );

  return (
    <Link className="mensajes-flotante" to={`/${espacio}/mensajes`}
      aria-label={total ? `Mensajes, ${total} sin leer` : 'Mensajes, sin mensajes pendientes'}>
      <span className="mensajes-flotante__icono">
        <img src="/images/mensajes-gatito.gif" alt="" />
      </span>
      {total > 0 && <span className="mensajes-flotante__contador" aria-hidden="true">{total > 99 ? '99+' : total}</span>}
    </Link>
  );
}
