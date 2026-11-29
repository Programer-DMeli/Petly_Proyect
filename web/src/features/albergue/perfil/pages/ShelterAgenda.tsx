import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import AsistenteChat from '../../../../components/AsistenteChat';
import MensajesFlotante from '../../../../components/MensajesFlotante';
import PetlyIcon from '../../../../components/PetlyIcon';
import { modalidad } from '../../../seguimiento/cronogramaDatos';
import {
  agendaTime,
  limaDay,
  type DashboardCase,
  type DashboardEvent,
} from '../shelterDashboardData';

type AgendaItem = {
  id: number;
  kind: 'followup' | 'event';
  title: string;
  date: string;
  to: string;
};

const filters = [
  { key: 'all', label: 'Todo' },
  { key: 'followup', label: 'Seguimientos' },
  { key: 'event', label: 'Eventos' },
] as const;
const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const monthLabel = new Intl.DateTimeFormat('es-PE', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const dayLabel = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeZone: 'UTC' });
const dayHeading = new Intl.DateTimeFormat('es-PE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

function calendarDate(day: string) {
  return new Date(`${day}T00:00:00Z`);
}

function agendaItems(cases: DashboardCase[], events: DashboardEvent[]): AgendaItem[] {
  return [
    ...cases.flatMap(expediente =>
      expediente.cronograma
        .filter(item => !item.cancelado_en && item.estado_entrega !== 'CANCELADA')
        .map(item => ({
          id: item.id,
          kind: 'followup' as const,
          title: item.reporte_bienestar
            ? `Revisar el reporte de ${item.mascota_nombre}`
            : `${modalidad[item.modalidad]} de ${item.mascota_nombre}`,
          date: item.programado_para,
          to: `/albergue/seguimientos?expediente=${expediente.id}`,
        }))
    ),
    ...events
      .filter(item => !item.cancelado)
      .map(item => ({
        id: item.id,
        kind: 'event' as const,
        title: item.titulo,
        date: item.inicio,
        to: `/albergue/eventos#evento-${item.id}`,
      })),
  ];
}

export default function ShelterAgenda({
  cases,
  events,
  status,
}: {
  cases: DashboardCase[];
  events: DashboardEvent[];
  status: ReactNode;
}) {
  const [today] = useState(() => limaDay(new Date()));
  const [selected, setSelected] = useState(today);
  const [filter, setFilter] = useState<(typeof filters)[number]['key']>('all');
  const current = calendarDate(selected);
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth();
  const first = new Date(Date.UTC(year, month, 1));
  const leading = (first.getUTCDay() + 6) % 7;
  const total = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const entries = new Map<string, AgendaItem[]>();

  for (const item of agendaItems(cases, events)) {
    const day = limaDay(item.date);
    const items = entries.get(day) ?? [];
    items.push(item);
    entries.set(day, items);
  }
  const visible = (entries.get(selected) ?? [])
    .filter(item => filter === 'all' || filter === item.kind)
    .sort((a, b) => agendaTime(a.date).localeCompare(agendaTime(b.date)));

  function moveMonth(offset: number) {
    const next = new Date(Date.UTC(year, month + offset, 1)).toISOString().slice(0, 10);
    setSelected(today.startsWith(next.slice(0, 7)) ? today : next);
  }

  return (
    <aside className="shelter-agenda" id="agenda-albergue" aria-labelledby="shelter-agenda-title">
      <header className="shelter-agenda__heading">
        <div>
          <h2 id="shelter-agenda-title">Agenda</h2>
          <p>Eventos y seguimientos</p>
        </div>
        <span className="shelter-agenda__icon">
          <PetlyIcon name="calendar" />
        </span>
      </header>
      <section className="shelter-calendar" aria-label="Calendario del albergue">
        <div className="shelter-calendar__heading">
          <button type="button" onClick={() => moveMonth(-1)} aria-label="Mes anterior">
            <PetlyIcon name="left" />
          </button>
          <h3 aria-live="polite">{monthLabel.format(first)}</h3>
          <button type="button" onClick={() => moveMonth(1)} aria-label="Mes siguiente">
            <PetlyIcon name="right" />
          </button>
        </div>
        <div className="shelter-calendar__grid">
          {weekdays.map(day => (
            <span className="shelter-calendar__weekday" key={day}>
              {day}
            </span>
          ))}
          {Array.from({ length: leading }, (_, index) => (
            <span aria-hidden="true" key={`empty-${index}`} />
          ))}
          {Array.from({ length: total }, (_, index) => {
            const day = index + 1;
            const date = new Date(Date.UTC(year, month, day));
            const key = date.toISOString().slice(0, 10);
            const items = entries.get(key) ?? [];
            const count = items.length;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={key === selected}
                aria-current={key === today ? 'date' : undefined}
                aria-label={`${dayLabel.format(date)}${count ? `, ${count} ${count === 1 ? 'actividad' : 'actividades'}` : ''}`}
                onClick={() => setSelected(key)}
              >
                {day}
                {count > 0 && (
                  <span className="shelter-calendar__dots" aria-hidden="true">
                    {items.some(item => item.kind === 'followup') && <i />}
                    {items.some(item => item.kind === 'event') && <i className="is-event" />}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="shelter-calendar__legend">
          <span>
            <i /> Seguimiento
          </span>
          <span>
            <i className="is-event" /> Evento de adopción
          </span>
        </div>
      </section>
      <section className="shelter-agenda__day" aria-labelledby="shelter-selected-day">
        <h3 id="shelter-selected-day" aria-live="polite">
          {dayHeading.format(current)}
        </h3>
        <div role="group" className="shelter-agenda__filters" aria-label="Filtrar agenda">
          {filters.map(item => (
            <button
              key={item.key}
              type="button"
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {status}
        <ul className="shelter-agenda__entries">
          {visible.map(item => (
            <li key={`${item.kind}-${item.id}`}>
              <Link
                to={item.to}
                className={`shelter-agenda__entry shelter-agenda__entry--${item.kind}`}
              >
                <span className="shelter-agenda__kind">
                  <i />
                  {item.kind === 'event' ? 'Evento de adopción' : 'Seguimiento posadopción'}
                </span>
                <strong>{item.title}</strong>
                <time dateTime={item.date}>{agendaTime(item.date)}</time>
                <PetlyIcon name="right" />
              </Link>
            </li>
          ))}
        </ul>
        {visible.length === 0 && !status && (
          <p className="shelter-dashboard__note">Sin actividades para esta fecha.</p>
        )}
      </section>
      <div className="shelter-agenda__footer">
        <Link className="shelter-text-link" to="/albergue/seguimientos">
          Ver seguimientos <PetlyIcon name="forward" />
        </Link>
      </div>
      <div className="shelter-agenda__accesses">
        <MensajesFlotante espacio="albergue" />
        <AsistenteChat />
      </div>
    </aside>
  );
}
