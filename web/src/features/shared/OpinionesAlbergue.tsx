import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import Feedback from '../../components/Feedback';
import PetlyIcon from '../../components/PetlyIcon';
import { ApiError, errorMessage, json, spring } from '../../services/http';
import { rutaResenasAlbergue, type ResumenResenasAlbergue, type TipoResena } from '../../services/resenasAlbergue';

type EstadoResena = { registrada: boolean; calificacion: number | null; elegible?: boolean; comentario?: string };
const estrellas = ['1', '2', '3', '4', '5'];
const resenaSchema = z.object({
  calificacion: z.string().regex(/^[1-5]$/, 'Elige una calificación de 1 a 5 estrellas.'),
  comentario: z.string().trim().min(1, 'Escribe un comentario sobre tu experiencia.').max(1000),
});
type DatosResena = z.infer<typeof resenaSchema>;

export default function OpinionesAlbergue({
  albergueId, permitirPublicar = true, enPerfil = false, tipo = 'ADOPCION', onPublicada,
}: {
  albergueId: number;
  permitirPublicar?: boolean;
  enPerfil?: boolean;
  tipo?: TipoResena;
  onPublicada?: (resumen: ResumenResenasAlbergue) => void;
}) {
  const ruta = rutaResenasAlbergue(albergueId);
  const directa = tipo === 'DIRECTA';
  const [estado, setEstado] = useState<EstadoResena | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  const dialogo = useRef<HTMLDialogElement>(null);
  const confirmacion = useRef<HTMLParagraphElement>(null);
  const enviando = useRef(false);
  const id = useId();
  const { control, register, handleSubmit, formState: { errors, isSubmitting } } = useForm<DatosResena>({
    resolver: zodResolver(resenaSchema),
    defaultValues: { calificacion: '', comentario: '' },
  });
  const calificacion = Number(useWatch({ control, name: 'calificacion' }));
  const comentario = useWatch({ control, name: 'comentario' });

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    const consulta = directa ? '?tipo=DIRECTA' : enPerfil ? '?consultarElegibilidad=true' : '';
    void spring<EstadoResena>(`${ruta}/mi-resena${consulta}`, { signal: controller.signal, cache: 'no-store' })
      .then(datos => { if (!controller.signal.aborted) setEstado(datos); })
      .catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [ruta, directa, enPerfil, intento]);

  useEffect(() => {
    if (abierto) dialogo.current?.showModal();
  }, [abierto]);

  function cerrar() {
    dialogo.current?.close();
    setAbierto(false);
    setError('');
  }

  async function enviar(datos: DatosResena) {
    if (enviando.current) return;
    enviando.current = true;
    setError('');
    const valor = Number(datos.calificacion);
    try {
      const resumen = await spring<ResumenResenasAlbergue>(directa ? `${ruta}?tipo=DIRECTA` : ruta, {
        method: 'POST', body: json({ calificacion: valor, comentario: datos.comentario }),
      });
      setEstado({ registrada: true, calificacion: valor, comentario: directa ? datos.comentario : undefined });
      cerrar();
      onPublicada?.(resumen);
      if (enPerfil) requestAnimationFrame(() => confirmacion.current?.focus());
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setEstado({ registrada: true, calificacion: null });
        cerrar();
        setIntento(actual => actual + 1);
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      enviando.current = false;
    }
  }

  if (estado?.registrada) return <div className={directa ? 'shelter-review-form shelter-review-form--saved' : undefined}>
    {directa && <h3><PetlyIcon name="message" /> Tu opinión directa</h3>}
    <p className="resena-registrada" role="status" tabIndex={-1} ref={confirmacion}>
      <strong>{directa ? 'Opinión registrada' : 'Reseña registrada'}</strong>
      {estado.calificacion != null && <span className="shelter-review__stars"
        aria-label={`Tu calificación de ${estado.calificacion} de 5 estrellas`}>
        {'★'.repeat(estado.calificacion)}{'☆'.repeat(5 - estado.calificacion)}
      </span>}
    </p>
    {directa && estado.comentario && <p className="shelter-review-form__saved-comment">{estado.comentario}</p>}
  </div>;
  if (!permitirPublicar) return null;
  if (!estado) return error ? <div>
    <Feedback error={error} />
    <button type="button" className="secondary" onClick={() => setIntento(actual => actual + 1)}>Reintentar consulta de reseña</button>
  </div> : <p role="status">Consultando tu reseña…</p>;

  if (enPerfil && !directa && !estado.elegible) return null;

  const formulario = <form className={`shelter-review-form${directa ? ' shelter-review-form--direct' : ''}`} noValidate aria-labelledby={`${id}-titulo`}
    onSubmit={event => { void handleSubmit(enviar)(event); }}>
    {directa ? <h3 id={`${id}-titulo`}><PetlyIcon name="message" /> Comparte tu opinión directa</h3>
      : <h2 id={`${id}-titulo`}>Calificar y opinar</h2>}
    <fieldset className="shelter-review-form__rating" disabled={isSubmitting}
      aria-describedby={errors.calificacion ? `${id}-error-estrellas` : undefined}>
      <legend>Calificación del albergue</legend>
      <div className="shelter-review-form__stars">
        {estrellas.map(valor => <label key={valor}>
          <input type="radio" className="visually-hidden" value={valor}
            aria-label={valor === '1' ? '1 estrella' : `${valor} estrellas`}
            aria-invalid={!!errors.calificacion} {...register('calificacion')} />
          <span className="shelter-review-form__star" data-selected={Number(valor) <= calificacion} aria-hidden="true">
            <PetlyIcon name="star" />
          </span>
        </label>)}
        {calificacion > 0 && <span className="shelter-review-form__value" aria-hidden="true">{calificacion} de 5</span>}
      </div>
      {errors.calificacion && <p className="feedback error" id={`${id}-error-estrellas`} role="alert">{errors.calificacion.message}</p>}
    </fieldset>
    <div className="shelter-review-form__comment">
      <label htmlFor={`${id}-opinion`}>{directa ? 'Tu comentario' : 'Tu opinión'}</label>
      <textarea id={`${id}-opinion`} maxLength={1000} rows={3} required disabled={isSubmitting}
        placeholder={directa ? '¿Qué valoras del albergue? ¿Qué podría mejorar?' : undefined}
        aria-invalid={!!errors.comentario} aria-describedby={errors.comentario ? `${id}-error-opinion` : `${id}-publica`}
        {...register('comentario')} />
      {directa && <span className="shelter-review-form__counter" aria-hidden="true">{comentario.length} / 1000</span>}
    </div>
    {errors.comentario && <p className="feedback error" id={`${id}-error-opinion`} role="alert">{errors.comentario.message}</p>}
    {error && <Feedback error={error} />}
    <div className="shelter-review-form__footer">
      <small id={`${id}-publica`}>{directa
        ? 'Puedes enviar una opinión directa pública por albergue.'
        : 'Tu comentario y calificación serán públicos.'}</small>
      {!directa && <button type="button" className="secondary" disabled={isSubmitting} onClick={cerrar}>Cancelar</button>}
      <button type="submit" className="shelter-review-form__send" disabled={isSubmitting}>
        <PetlyIcon name="send" /> {isSubmitting ? 'Enviando…' : directa ? 'Enviar opinión' : 'Publicar reseña'}
      </button>
    </div>
  </form>;

  return directa ? formulario : <>
    <button type="button" className="secondary" onClick={() => setAbierto(true)}>
      {enPerfil ? 'Escribir reseña de adopción' : 'Opiniones y reseñas'}
    </button>
    {abierto && <dialog className="resena-dialog" ref={dialogo} aria-labelledby={`${id}-titulo`}
      onCancel={event => { event.preventDefault(); if (!isSubmitting) cerrar(); }}>
      {formulario}
    </dialog>}
  </>;
}
