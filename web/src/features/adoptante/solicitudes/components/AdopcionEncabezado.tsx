import type { ReactNode } from 'react';
import PetlyIcon, { type PetlyIconName } from '../../../../components/PetlyIcon';
import './adopcion-encabezado.css';

export default function AdopcionEncabezado({ id, titulo, descripcion, icono, etiqueta, enlace, children }: {
  id: string;
  titulo: string;
  descripcion: ReactNode;
  icono: PetlyIconName;
  etiqueta?: string;
  enlace?: ReactNode;
  children?: ReactNode;
}) {
  return <header className="adopcion-encabezado">
    <div>
      {enlace}
      <div className="adopcion-encabezado__texto">
        <span className="adopcion-encabezado__icono"><PetlyIcon name={icono} /></span>
        <div>
          {etiqueta && <p className="adopcion-encabezado__etiqueta">{etiqueta}</p>}
          <h1 id={id}>{titulo}</h1>
          <p>{descripcion}</p>
        </div>
      </div>
      {children}
    </div>
    <div className="adopcion-encabezado__arte" aria-hidden="true">
      <img src="/images/historia-adopcion-mascotas.png" alt="" />
    </div>
  </header>;
}
