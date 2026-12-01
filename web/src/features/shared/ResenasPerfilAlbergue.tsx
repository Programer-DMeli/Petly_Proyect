import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../components/Feedback';
import PetlyIcon from '../../components/PetlyIcon';
import { errorMessage } from '../../services/http';
import { consultarResenasAlbergue, type ResumenResenasAlbergue } from '../../services/resenasAlbergue';
import OpinionesAlbergue from './OpinionesAlbergue';

const fechaMedia = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' });

function fechaResena(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : fechaMedia.format(date);
}

export default function ResenasPerfilAlbergue({ albergueId, nombre, cuenta }: {
  albergueId: number;
  nombre: string;
  cuenta?: string;
}) {
  const [resumen, setResumen] = useState<ResumenResenasAlbergue | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const consulta = useRef<AbortController>(null);

  useEffect(() => {
    const controller = new AbortController();
    consulta.current = controller;
    const { signal } = controller;
    void consultarResenasAlbergue(albergueId, signal)
      .then(result => { if (!signal.aborted) setResumen(result); })
      .catch(cause => { if (!signal.aborted) setError(errorMessage(cause)); })
      .finally(() => { if (!signal.aborted) setCargando(false); });
    return () => controller.abort();
  }, [albergueId]);

  function mostrarPublicada(result: ResumenResenasAlbergue) {
    consulta.current?.abort();
    setResumen(result);
    setError('');
    setCargando(false);
  }

  return <section className="shelter-profile__section shelter-reviews" aria-labelledby="resenas-albergue-titulo">
    <div className="shelter-reviews__heading">
      <h2 id="resenas-albergue-titulo"><PetlyIcon name="star" /> Reseñas de {nombre}</h2>
    </div>
    <div className={`shelter-reviews__layout${cuenta ? ' shelter-reviews__layout--interactive' : ''}`}>
      <div className="shelter-reviews__summary" aria-live="polite">
        {cargando ? <span role="status">Cargando reseñas…</span>
          : resumen && <>
            <strong>{Number(resumen.promedio).toFixed(2)} <span aria-hidden="true">★</span></strong>
            <span>{resumen.total} {resumen.total === 1 ? 'reseña' : 'reseñas'}</span>
          </>}
      </div>
      {cuenta && <div className="shelter-reviews__options" key={cuenta}>
        <OpinionesAlbergue albergueId={albergueId} enPerfil tipo="DIRECTA" onPublicada={mostrarPublicada} />
      </div>}
      <aside className="shelter-reviews__adoption">
        <h3><PetlyIcon name="heart" /> Reseña de adopción</h3>
        <p>Disponible cuando el albergue valide el cierre de tu adopción.</p>
        {cuenta && <OpinionesAlbergue albergueId={albergueId} enPerfil onPublicada={mostrarPublicada} />}
        <Link to="/adoptante/solicitudes">Ver mis solicitudes <PetlyIcon name="forward" /></Link>
      </aside>
    </div>
    {error && <Feedback error={error} />}
    {cargando ? null : resumen?.resenas.length ? <div className="shelter-reviews__list" role="region" aria-label="Reseñas publicadas">
      {resumen.resenas.map(resena => <article className="shelter-review" key={resena.id}>
        <span className="shelter-review__avatar" aria-hidden="true"><PetlyIcon name="paw" /></span>
        <div className="shelter-review__heading">
          <span aria-label={`${resena.calificacion} de 5 estrellas`} className="shelter-review__stars">
            {'★'.repeat(resena.calificacion)}{'☆'.repeat(5 - resena.calificacion)}
          </span>
          <span className="shelter-review__type" data-type={resena.tipo ?? 'ADOPCION'}>
            {resena.tipo === 'DIRECTA' ? 'Opinión directa' : 'Adopción con cierre validado'}
          </span>
          <time dateTime={resena.creado_en}>{fechaResena(resena.creado_en)}</time>
        </div>
        <p>{resena.comentario}</p>
        {resena.respuesta_albergue && <aside className="shelter-review__reply">
          <strong>Respuesta de {nombre}</strong>
          <p>{resena.respuesta_albergue}</p>
        </aside>}
      </article>)}
    </div> : resumen && <p className="shelter-profile__empty">Todavía no hay reseñas para este albergue.</p>}
  </section>;
}
