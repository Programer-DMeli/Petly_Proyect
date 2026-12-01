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

  const listaResenas = cargando ? null : resumen?.resenas.length ? <div className="shelter-reviews__list" role="region" aria-label="Reseñas publicadas">
    {resumen.resenas.map(resena => <article className="shelter-review" key={resena.id}>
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
  </div> : resumen ? <p className="shelter-profile__empty">Todavía no hay reseñas para este albergue.</p> : null;

  return <section className="shelter-profile__section shelter-reviews" aria-labelledby="resenas-albergue-titulo">
    <div className="shelter-reviews__heading">
      <h2 id="resenas-albergue-titulo"><PetlyIcon name="star" /> Reseñas de {nombre}</h2>
      <div className="shelter-reviews__summary" aria-live="polite">
        {cargando ? <span role="status">Cargando reseñas…</span>
          : resumen && <>
            <strong>{Number(resumen.promedio).toFixed(2)}</strong>
            <span className="shelter-reviews__rating-stars" role="img"
              aria-label={`${Number(resumen.promedio).toFixed(2)} de 5 estrellas`}>
              {'★'.repeat(Math.round(Number(resumen.promedio)))}{'☆'.repeat(5 - Math.round(Number(resumen.promedio)))}
            </span>
            <span>{resumen.total} {resumen.total === 1 ? 'reseña' : 'reseñas'}</span>
          </>}
      </div>
    </div>
    {error && <Feedback error={error} />}
    {cuenta && <div className="shelter-reviews__options" key={cuenta}>
      <OpinionesAlbergue albergueId={albergueId} enPerfil tipo="DIRECTA" onPublicada={mostrarPublicada} />
      <aside className="shelter-reviews__adoption">
        <h3><PetlyIcon name="check" /> Reseña de adopción</h3>
        <p>Disponible cuando el albergue valide el cierre de tu adopción.</p>
        <OpinionesAlbergue albergueId={albergueId} enPerfil onPublicada={mostrarPublicada} />
        <Link to="/adoptante/solicitudes">Ver mis solicitudes</Link>
        {listaResenas}
      </aside>
    </div>}
    {!cuenta && listaResenas}
  </section>;
}
