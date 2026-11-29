import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, json, errorMessage, mediaUrl } from '../../../../services/http';
import {
  estadoEvento,
  type EventoAdopcion,
  type PaginaEventos,
} from '../../../shared/eventosAdopcion';
import ShelterFormCard from '../ShelterFormCard';
import { campoHorario, horaLima, limaLocal } from './publicacionesHorario';
import './eventos-albergue.css';

const endpoint = '/api/eventos/';
const lima = { timeZone: 'America/Lima' };
const fecha = new Intl.DateTimeFormat('es-PE', {
  ...lima,
  dateStyle: 'medium',
  timeStyle: 'short',
});
const fechaCorta = new Intl.DateTimeFormat('es-PE', { ...lima, dateStyle: 'short' });
const hora = new Intl.DateTimeFormat('es-PE', { ...lima, timeStyle: 'short' });
const dia = new Intl.DateTimeFormat('es-PE', { ...lima, day: '2-digit' });
const mes = new Intl.DateTimeFormat('es-PE', { ...lima, month: 'long' });
const estados = {
  programado: 'Programado',
  activo: 'En curso',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
};

const esquema = z
  .object({
    titulo: z.string().trim().min(1, 'Escribe un título.').max(150),
    descripcion: z.string().trim().min(1, 'Describe el evento.').max(3000),
    inicio: z.string().min(1, 'Indica la fecha y hora de inicio.'),
    fin: z.string().min(1, 'Indica la fecha y hora de fin.'),
    ubicacion: z.string().trim().min(1, 'Indica dónde se realizará.').max(255),
    contacto_publico: z.string().trim().min(1, 'Indica un medio de contacto.').max(150),
    afiche_necesario_para: campoHorario,
  })
  .refine(draft => !draft.inicio || !draft.fin || draft.fin > draft.inicio, {
    path: ['fin'],
    message: 'El fin debe ser posterior al inicio.',
  });
type Draft = z.infer<typeof esquema>;
const empty: Draft = {
  titulo: '',
  descripcion: '',
  inicio: '',
  fin: '',
  ubicacion: '',
  contacto_publico: '',
  afiche_necesario_para: '',
};

function TarjetaEvento({
  evento,
  ahora,
  busy,
  editar,
  cancelar,
}: {
  evento: EventoAdopcion;
  ahora: number;
  busy: boolean;
  editar: () => void;
  cancelar: () => void;
}) {
  const estado = estadoEvento(evento, ahora);
  const inicio = new Date(evento.inicio);
  const fin = new Date(evento.fin);
  const mismoDia = fechaCorta.format(inicio) === fechaCorta.format(fin);
  return (
    <article
      className="shelter-event"
      id={`evento-${evento.id}`}
      aria-labelledby={`evento-titulo-${evento.id}`}
      data-state={estado}
      tabIndex={-1}
    >
      <div className="shelter-event__banner">
        <time className="shelter-event__date" dateTime={evento.inicio}>
          <strong>{dia.format(inicio)}</strong>
          <span>{mes.format(inicio)}</span>
        </time>
        <PetlyIcon name="paw" />
        <span className="shelter-event__status">{estados[estado]}</span>
      </div>
      <div className="shelter-event__body">
        <h3 id={`evento-titulo-${evento.id}`}>{evento.titulo}</h3>
        <p className="shelter-event__description">{evento.descripcion}</p>
        <dl className="shelter-event__facts">
          <div>
            <dt>
              <PetlyIcon name="calendar" />
              Horario
            </dt>
            <dd>
              <time dateTime={evento.inicio}>{fecha.format(inicio)}</time> –{' '}
              <time dateTime={evento.fin}>{mismoDia ? hora.format(fin) : fecha.format(fin)}</time>
            </dd>
          </div>
          <div>
            <dt>
              <PetlyIcon name="building" />
              Lugar
            </dt>
            <dd>{evento.ubicacion}</dd>
          </div>
          <div>
            <dt>
              <PetlyIcon name="phone" />
              Contacto
            </dt>
            <dd>{evento.contacto_publico}</dd>
          </div>
        </dl>
        {evento.afiche && (
          <div className="shelter-event__poster">
            {evento.afiche.png_url && (
              <img
                src={mediaUrl(evento.afiche.png_url)}
                alt={`Afiche de ${evento.titulo}`}
                loading="lazy"
              />
            )}
            {evento.afiche.desactualizado ? (
              <p>El afiche anterior necesita actualizarse.</p>
            ) : (
              (evento.afiche.estado === 'PENDIENTE' || evento.afiche.estado === 'RESERVADO') && (
                <p>Preparando el afiche…</p>
              )
            )}
            {evento.afiche.pedido_id && (
              <Link to={`/albergue/publicaciones?pedido=${evento.afiche.pedido_id}`}>
                Ver publicación
              </Link>
            )}
          </div>
        )}
      </div>
      {!evento.cancelado && (
        <div className="shelter-event__actions">
          <button type="button" className="secondary" disabled={busy} onClick={editar}>
            Editar evento
          </button>
          <button
            type="button"
            className="shelter-event__cancel"
            disabled={busy}
            onClick={cancelar}
          >
            Cancelar evento
          </button>
        </div>
      )}
    </article>
  );
}

export default function EventosPage() {
  const { hash } = useLocation();
  const eventId = /^#evento-[1-9]\d*$/.test(hash) ? Number(hash.slice(8)) : null;
  const [rows, setRows] = useState<EventoAdopcion[]>([]);
  const [editing, setEditing] = useState<EventoAdopcion | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [cancelando, setCancelando] = useState(false);
  const operacion = useRef(false);
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Draft>({
    resolver: zodResolver(esquema),
    defaultValues: empty,
  });
  const busy = isSubmitting || cancelando;
  const actualizar = () => setRevision(value => value + 1);
  const afichesPendientes = rows.some(
    evento => evento.afiche?.estado === 'PENDIENTE' || evento.afiche?.estado === 'RESERVADO'
  );

  useEffect(() => {
    if (!afichesPendientes) return;
    const timer = window.setInterval(() => setRevision(value => value + 1), 9000);
    return () => window.clearInterval(timer);
  }, [afichesPendientes]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function cargar() {
      setLoading(true);
      setLoadError('');
      try {
        const items: EventoAdopcion[] = [];
        let numero = 1;
        let siguiente;
        do {
          const respuesta: PaginaEventos = await django(
            numero === 1 ? endpoint : `${endpoint}?page=${numero}`,
            { signal }
          );
          if (signal.aborted) return;
          items.push(...(Array.isArray(respuesta) ? respuesta : respuesta.results));
          siguiente = !Array.isArray(respuesta) && respuesta.next;
          numero += 1;
        } while (siguiente);
        setRows(items);
      } catch (cause) {
        if (!signal.aborted) setLoadError(errorMessage(cause));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void cargar();
    return () => controller.abort();
  }, [revision]);

  const eventoEnlazado = rows.some(evento => evento.id === eventId);
  useEffect(() => {
    if (eventoEnlazado) document.getElementById(`evento-${eventId}`)?.focus();
    if (hash === '#publicar-evento') setFocus('titulo');
  }, [eventId, eventoEnlazado, hash, setFocus]);

  useEffect(() => {
    if (editing) setFocus('titulo');
  }, [editing, setFocus]);

  function cerrarEdicion() {
    setEditing(null);
    reset(empty);
  }

  function editar(evento: EventoAdopcion) {
    setEditing(evento);
    reset({
      titulo: evento.titulo,
      descripcion: evento.descripcion,
      inicio: limaLocal(evento.inicio),
      fin: limaLocal(evento.fin),
      ubicacion: evento.ubicacion,
      contacto_publico: evento.contacto_publico,
      afiche_necesario_para: '',
    });
    setError('');
    setSuccess('');
  }

  async function guardar(draft: Draft) {
    if (operacion.current) return;
    operacion.current = true;
    setError('');
    setSuccess('');
    try {
      const { inicio, fin, afiche_necesario_para, ...datos } = draft;
      await django(editing ? `${endpoint}${editing.id}/` : endpoint, {
        method: editing ? 'PATCH' : 'POST',
        body: json({
          ...datos,
          ...(!editing || inicio !== limaLocal(editing.inicio) ? { inicio: horaLima(inicio) } : {}),
          ...(!editing || fin !== limaLocal(editing.fin) ? { fin: horaLima(fin) } : {}),
          ...(!editing && afiche_necesario_para
            ? { afiche_necesario_para: horaLima(afiche_necesario_para) }
            : {}),
        }),
      });
      cerrarEdicion();
      setSuccess(
        editing
          ? 'Cambios guardados.'
          : 'Evento publicado. Los adoptantes recibirán un aviso en Petly.'
      );
      actualizar();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      operacion.current = false;
    }
  }

  async function cancelar(evento: EventoAdopcion) {
    if (
      operacion.current ||
      !window.confirm(`¿Cancelar «${evento.titulo}»? Se conservará en tu agenda.`)
    )
      return;
    operacion.current = true;
    setCancelando(true);
    setError('');
    setSuccess('');
    try {
      await django(`${endpoint}${evento.id}/`, {
        method: 'PATCH',
        body: json({ cancelado: true }),
      });
      if (editing?.id === evento.id) cerrarEdicion();
      setSuccess('Evento cancelado.');
      actualizar();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      operacion.current = false;
      setCancelando(false);
    }
  }

  function campo(
    nombre: keyof Draft,
    label: string,
    opciones: { maxLength?: number; type?: 'datetime-local'; opcional?: boolean } = {}
  ) {
    const id = `publicar-evento-${nombre}`;
    const mensaje = errors[nombre]?.message;
    const props = {
      ...register(nombre),
      id,
      required: !opciones.opcional,
      maxLength: opciones.maxLength,
      'aria-invalid': Boolean(mensaje),
      'aria-describedby': mensaje ? `${id}-error` : undefined,
    };
    return (
      <div className="shelter-events__field">
        <label htmlFor={id}>{label}</label>
        {nombre === 'descripcion' ? (
          <textarea {...props} rows={3} />
        ) : (
          <input {...props} type={opciones.type} />
        )}
        {mensaje && (
          <span className="shelter-events__field-error" id={`${id}-error`}>
            {mensaje}
          </span>
        )}
      </div>
    );
  }

  const ahora = Date.now();
  return (
    <section className="card shelter-events" aria-labelledby="shelter-events-title">
      <header className="shelter-events__header">
        <span className="shelter-events__header-icon">
          <PetlyIcon name="calendar" />
        </span>
        <div>
          <h1 id="shelter-events-title">Eventos de adopción</h1>
          <p>Los eventos publicados aparecen en la agenda de los adoptantes.</p>
        </div>
      </header>
      <form
        id="publicar-evento"
        className="shelter-form shelter-events__form"
        onSubmit={event => void handleSubmit(guardar)(event)}
        aria-labelledby="shelter-events-form-title"
      >
        <h2 id="shelter-events-form-title">{editing ? 'Editar evento' : 'Publicar evento'}</h2>
        <fieldset disabled={busy}>
          <div className="shelter-form-cards">
            <ShelterFormCard title="Detalles del evento" icon="file" heading="h3">
              {campo('titulo', 'Título del evento', { maxLength: 150 })}
              {campo('descripcion', 'Descripción del evento', { maxLength: 3000 })}
            </ShelterFormCard>
            <ShelterFormCard title="Fecha, lugar y contacto" icon="calendar" heading="h3">
              <div className="shelter-events__dates">
                {campo('inicio', 'Inicio del evento', { type: 'datetime-local' })}
                {campo('fin', 'Fin del evento', { type: 'datetime-local' })}
              </div>
              <p className="shelter-events__hint">Hora de Lima, Perú.</p>
              <div className="shelter-events__venue">
                {campo('ubicacion', 'Ubicación del evento', { maxLength: 255 })}
                {campo('contacto_publico', 'Contacto público del evento', { maxLength: 150 })}
              </div>
              {!editing && (
                <details>
                  <summary>Programar el afiche</summary>
                  {campo('afiche_necesario_para', 'Afiche listo para (hora de Lima)', {
                    type: 'datetime-local',
                    opcional: true,
                  })}
                </details>
              )}
            </ShelterFormCard>
          </div>
          <div className="shelter-form__actions">
            {editing && (
              <button type="button" className="secondary" onClick={cerrarEdicion}>
                Descartar edición
              </button>
            )}
            <button type="submit">
              <PetlyIcon name={editing ? 'check' : 'calendar'} />
              {isSubmitting ? 'Guardando…' : editing ? 'Guardar evento' : 'Publicar evento'}
            </button>
          </div>
        </fieldset>
      </form>
      <Feedback error={error} success={success} />
      <section aria-labelledby="shelter-events-agenda">
        <div className="shelter-events__agenda">
          <h2 id="shelter-events-agenda">Agenda del albergue</h2>
          <button
            className="secondary"
            type="button"
            disabled={loading || busy}
            onClick={actualizar}
          >
            Actualizar eventos
          </button>
        </div>
        <Feedback error={loadError} />
        {loading && <p role="status">Cargando eventos…</p>}
        {!loading && !loadError && !rows.length && (
          <p className="shelter-events__empty">
            Cuando publiques un evento, aparecerá en tu agenda.
          </p>
        )}
        <div className="shelter-events__grid">
          {rows.map(evento => (
            <TarjetaEvento
              key={evento.id}
              evento={evento}
              ahora={ahora}
              busy={busy}
              editar={() => editar(evento)}
              cancelar={() => void cancelar(evento)}
            />
          ))}
        </div>
      </section>
    </section>
  );
}
