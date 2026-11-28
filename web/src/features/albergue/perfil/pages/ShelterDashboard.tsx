import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import MensajesFlotante from '../../../../components/MensajesFlotante';
import PetlyIcon, { type PetlyIconName } from '../../../../components/PetlyIcon';
import { mediaUrl } from '../../../../services/http';
import type { EstadoSolicitudAdopcion } from '../../../../services/types';
import {
  limaDay,
  readCases,
  readEvents,
  readRequests,
  readShelter,
  readStories,
  useDashboardResource,
  type DashboardCase,
  type DashboardRequest,
} from '../shelterDashboardData';
import ShelterAgenda from './ShelterAgenda';

type StoryCard = {
  id: string | number;
  title?: string;
  description?: string;
  image?: string;
  alt?: string;
  highlighted?: boolean;
};

const editorialCards: StoryCard[] = [4, 5, 6].map(id => ({
  id: `editorial-${id}`,
  image: `/images/carruseles/imagen_${id}.png`,
}));
const requestLabels: Record<EstadoSolicitudAdopcion, string> = {
  PENDIENTE: 'Pendiente',
  OBSERVADA: 'Observada',
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
  CANCELADA: 'Cancelada',
  ENTREGADA: 'Entregada',
};
const actions = [
  {
    label: 'Registrar mascota',
    to: '/albergue/mascotas#registrar-mascota',
    icon: 'paw',
    primary: true,
  },
  { label: 'Mensajes', to: '/albergue/mensajes' },
  {
    label: 'Publicar evento',
    to: '/albergue/eventos#publicar-evento',
    icon: 'calendar',
    primary: false,
  },
  {
    label: 'Publicar necesidad',
    to: '/albergue/necesidades#publicar-necesidad',
    icon: 'gift',
    primary: true,
  },
] as const;

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="shelter-dashboard__error">
      <Feedback error={message} />
      <button className="secondary" type="button" onClick={retry}>
        Reintentar
      </button>
    </div>
  );
}

function StoryMosaic({ cards }: { cards: StoryCard[] }) {
  return (
    <div className="shelter-stories__mosaic">
      {cards.map((card, index) => (
        <article className="shelter-story" key={card.id} aria-hidden={!card.title || undefined}>
          {card.image && <img src={card.image} alt={card.alt ?? ''} />}
          {card.title && (
            <>
              <div className="shelter-story__copy">
                {index === 0 && (
                  <span className="shelter-story__badge">
                    <PetlyIcon name="book" />{' '}
                    {card.highlighted ? 'Historia destacada' : 'Historia reciente'}
                  </span>
                )}
                <h3>{card.title}</h3>
                {card.description && <p>{card.description}</p>}
              </div>
              {card.highlighted && (
                <span className="shelter-story__heart">
                  <PetlyIcon name="heart" />
                </span>
              )}
            </>
          )}
        </article>
      ))}
    </div>
  );
}

function ShelterStories({ shelterId }: { shelterId: number }) {
  const read = useCallback((signal: AbortSignal) => readStories(shelterId, signal), [shelterId]);
  const { result, retry } = useDashboardResource(read);
  if (result.state === 'error')
    return (
      <>
        <StoryMosaic cards={editorialCards} />
        <LoadError message={result.message} retry={retry} />
      </>
    );
  if (result.state === 'loading')
    return (
      <>
        <StoryMosaic cards={editorialCards} />
        <p className="shelter-dashboard__note" role="status">
          Cargando historias…
        </p>
      </>
    );
  const cards = result.data.map<StoryCard>(story => ({
    id: story.id,
    title: story.mascota_nombre,
    description: story.historia,
    image: mediaUrl(story.fotos[0]?.descarga_url),
    alt: `Foto de la historia de ${story.mascota_nombre}`,
    highlighted: story.destacado,
  }));
  return (
    <>
      <StoryMosaic cards={[...cards, ...editorialCards.slice(cards.length)]} />
      {cards.length === 0 && (
        <p className="shelter-dashboard__note">Todavía no hay historias publicadas.</p>
      )}
    </>
  );
}

function Summary({ requests, cases }: { requests?: DashboardRequest[]; cases?: DashboardCase[] }) {
  const today = limaDay(new Date());
  const month = today.slice(0, 7);
  const previous = new Date(`${month}-01T00:00:00Z`);
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  const previousMonth = previous.toISOString().slice(0, 7);
  const pending = requests?.filter(item => item.estado === 'PENDIENTE');
  const oldest = pending?.at(-1);
  const waitingDays = oldest
    ? Math.round((Date.parse(today) - Date.parse(limaDay(oldest.fecha_solicitud))) / 86400000)
    : 0;
  const items: {
    label: string;
    value?: number;
    description: string;
    icon: PetlyIconName;
    tag?: string;
  }[] = [
    {
      label: 'Solicitudes por revisar',
      value: pending?.length,
      icon: 'file',
      tag: pending?.length ? 'pendientes' : undefined,
      description: !pending
        ? 'Pendientes de revisión.'
        : !oldest
          ? 'No hay solicitudes pendientes.'
          : waitingDays <= 0
            ? 'La más antigua ingresó hoy.'
            : `La más antigua espera hace ${waitingDays} ${waitingDays === 1 ? 'día' : 'días'}.`,
    },
    {
      label: 'Entregas por coordinar',
      icon: 'calendar',
      value: requests?.filter(item => item.estado === 'APROBADA' && !item.fecha_recojo_programado)
        .length,
      description: 'Adopciones aprobadas sin fecha de entrega.',
    },
    {
      label: 'Adopciones concretadas',
      icon: 'check',
      value: cases?.filter(item => item.fecha_entrega?.startsWith(month)).length,
      tag: cases ? 'Este mes' : undefined,
      description: cases
        ? `Mes anterior: ${cases.filter(item => item.fecha_entrega?.startsWith(previousMonth)).length}`
        : 'Entregas confirmadas este mes.',
    },
  ];

  return (
    <section className="shelter-summary" aria-labelledby="shelter-summary-title">
      <h2 id="shelter-summary-title">Resumen de adopciones</h2>
      <div className="shelter-summary__grid">
        {items.map(item => (
          <article className="shelter-surface shelter-stat" key={item.label}>
            <h3>
              <span className="shelter-small-icon">
                <PetlyIcon name={item.icon} />
              </span>
              {item.label}
            </h3>
            <p className="shelter-stat__number">
              <strong>{item.value ?? '—'}</strong>
              {item.tag && (
                <span
                  className={
                    item.icon === 'file' ? 'shelter-pill shelter-pill--pending' : undefined
                  }
                >
                  {item.tag}
                </span>
              )}
            </p>
            <p>{item.description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function ShelterDashboard() {
  const profile = useDashboardResource(readShelter);
  const requests = useDashboardResource(readRequests);
  const cases = useDashboardResource(readCases);
  const events = useDashboardResource(readEvents);
  const shelter = profile.result.state === 'ready' ? profile.result.data : null;
  const requestRows = requests.result.state === 'ready' ? requests.result.data : undefined;
  const caseRows = cases.result.state === 'ready' ? cases.result.data : undefined;
  const eventRows = events.result.state === 'ready' ? events.result.data : undefined;
  const agendaStatus =
    cases.result.state === 'loading' || events.result.state === 'loading' ? (
      <p className="shelter-dashboard__note" role="status">
        Cargando agenda…
      </p>
    ) : cases.result.state === 'error' || events.result.state === 'error' ? (
      <>
        {cases.result.state === 'error' && (
          <LoadError message={`Seguimientos: ${cases.result.message}`} retry={cases.retry} />
        )}
        {events.result.state === 'error' && (
          <LoadError message={`Eventos: ${events.result.message}`} retry={events.retry} />
        )}
      </>
    ) : null;

  return (
    <div className="shelter-dashboard">
      <div className="shelter-dashboard__body">
        <header className="shelter-dashboard__heading">
          <nav aria-label="Ruta de navegación" className="shelter-breadcrumb">
            <Link to="/albergue?seccion=datos">Mi albergue</Link>
            <PetlyIcon name="right" />
            <strong aria-current="page">Inicio</strong>
            <Link className="shelter-breadcrumb__agenda" to="#agenda-albergue">
              <PetlyIcon name="calendar" /> Agenda
            </Link>
          </nav>
          <h1>Panel del albergue</h1>
          {shelter && <p>{shelter.nombre}</p>}
          {profile.result.state === 'loading' && <p role="status">Cargando albergue…</p>}
          {profile.result.state === 'error' && (
            <LoadError message={profile.result.message} retry={profile.retry} />
          )}
          {profile.result.state === 'ready' && !shelter && (
            <Link className="shelter-text-link" to="/albergue?seccion=datos">
              Registrar mi albergue <PetlyIcon name="forward" />
            </Link>
          )}
        </header>
        <section className="shelter-stories" aria-labelledby="shelter-stories-title">
          <div className="shelter-stories__intro">
            <p>
              <PetlyIcon name="heart" /> Historias de adopción
            </p>
            <h2 id="shelter-stories-title">Cada adopción empieza aquí.</h2>
            <p>Revisa las historias que comparten las familias adoptantes.</p>
            <Link className="shelter-primary-link" to="/albergue/casos-exito">
              Revisar historias <PetlyIcon name="forward" />
            </Link>
          </div>
          {shelter ? (
            <ShelterStories key={shelter.id} shelterId={shelter.id} />
          ) : (
            <StoryMosaic cards={editorialCards} />
          )}
        </section>
        <Summary requests={requestRows} cases={caseRows} />
        <div className="shelter-dashboard__lower">
          <section
            className="shelter-surface shelter-recent"
            aria-labelledby="shelter-recent-title"
          >
            <header>
              <div>
                <h2 id="shelter-recent-title">Solicitudes recientes</h2>
                <p>Revisa el estado de cada postulación.</p>
              </div>
              <Link className="shelter-text-link" to="/albergue/solicitudes">
                Ver todas <PetlyIcon name="forward" />
              </Link>
            </header>
            {requests.result.state === 'loading' && (
              <p className="shelter-dashboard__note" role="status">
                Cargando solicitudes…
              </p>
            )}
            {requests.result.state === 'error' && (
              <LoadError message={requests.result.message} retry={requests.retry} />
            )}
            {requestRows?.length === 0 && (
              <p className="shelter-dashboard__note">Todavía no hay solicitudes.</p>
            )}
            {Boolean(requestRows?.length) && (
              <ul>
                {requestRows?.slice(0, 3).map(item => (
                  <li key={item.id}>
                    <Link to={`/albergue/solicitudes?solicitud=${item.id}`}>
                      <span className="shelter-small-icon">
                        <PetlyIcon name="paw" />
                      </span>
                      <span>
                        <strong>{item.mascota_nombre}</strong>
                        <small>Solicitud #{String(item.id).padStart(3, '0')}</small>
                      </span>
                      <span className={`shelter-pill shelter-pill--${item.estado.toLowerCase()}`}>
                        {item.estado_display ?? requestLabels[item.estado]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="shelter-surface shelter-quick" aria-labelledby="shelter-quick-title">
            <h2 id="shelter-quick-title">Accesos rápidos</h2>
            <p>Ve directo a las tareas más frecuentes.</p>
            <div className="shelter-quick__grid">
              {actions.map(action =>
                !('icon' in action) ? (
                  <MensajesFlotante key={action.to} espacio="albergue" inline />
                ) : (
                  <Link
                    key={action.to}
                    className={`shelter-quick__link${action.primary ? ' shelter-quick__link--primary' : ''}`}
                    to={action.to}
                  >
                    <PetlyIcon name={action.icon} /> {action.label}
                  </Link>
                )
              )}
            </div>
          </section>
        </div>
      </div>
      <ShelterAgenda cases={caseRows ?? []} events={eventRows ?? []} status={agendaStatus} />
    </div>
  );
}
