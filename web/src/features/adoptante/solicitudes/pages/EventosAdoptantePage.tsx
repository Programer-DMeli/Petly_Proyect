import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage, mediaUrl } from '../../../../services/http';
import { estadoEvento, type EventoAdopcion as Evento, type PaginaEventos } from '../../../shared/eventosAdopcion';
import './eventos-adoptante.css';

const zona = { timeZone: 'America/Lima' };
const dia = new Intl.DateTimeFormat('es-PE', { ...zona, day: '2-digit' });
const mes = new Intl.DateTimeFormat('es-PE', { ...zona, month: 'short' });
const anio = new Intl.DateTimeFormat('es-PE', { ...zona, year: 'numeric' });
const fecha = new Intl.DateTimeFormat('es-PE', { ...zona, dateStyle: 'medium' });
const hora = new Intl.DateTimeFormat('es-PE', { ...zona, timeStyle: 'short' });
const estados = {
  programado: { texto: 'Programado', icono: 'calendar' },
  activo: { texto: 'En curso', icono: 'clock' },
  finalizado: { texto: 'Finalizado', icono: 'check' },
  cancelado: { texto: 'Cancelado', icono: 'cancel' },
} as const;
const iconos = {
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  cancel: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9l6 6m0-6-6 6',
  pin: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  phone: 'M7 3H4a1 1 0 0 0-1 1c0 10 7 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2a13 13 0 0 1-7-7l2-2-2-5Z',
  refresh: 'M20 7v5h-5M4 17v-5h5m11 0a8 8 0 0 0-14-5M4 12a8 8 0 0 0 14 5',
  search: 'M21 21l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  close: 'm6 6 12 12M18 6 6 18',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10h.01',
} as const;

function EventoIcon({ name }: { name: keyof typeof iconos }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={iconos[name]} /></svg>;
}

function descargarCalendario(evento: Evento) {
  const instante = (date: Date) => date.toISOString().replace(/[-:]|\.\d+/g, '');
  const texto = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r\n|[\r\n]/g, '\\n')
    .replace(/,/g, '\\,').replace(/;/g, '\\;');
  const url = URL.createObjectURL(new Blob([[
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Petly//Eventos//ES', 'BEGIN:VEVENT',
    `UID:evento-${evento.id}@${window.location.hostname}`,
    `DTSTAMP:${instante(new Date())}`,
    `DTSTART:${instante(new Date(evento.inicio))}`, `DTEND:${instante(new Date(evento.fin))}`,
    `SUMMARY:${texto(evento.titulo)}`, `DESCRIPTION:${texto(evento.descripcion)}`, `LOCATION:${texto(evento.ubicacion)}`,
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `petly-evento-${evento.id}.ics`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function TarjetaEvento({ evento, estado }: { evento: Evento; estado: keyof typeof estados }) {
  const inicio = new Date(evento.inicio);
  const fin = new Date(evento.fin);
  const fechasValidas = Number.isFinite(+inicio) && Number.isFinite(+fin);
  const { texto, icono } = estados[estado];
  return <article className="adopter-event" id={`evento-${evento.id}`} tabIndex={-1} aria-labelledby={`adopter-event-${evento.id}`}>
    {fechasValidas && <time className="adopter-event__date" dateTime={evento.inicio}>
      <strong>{dia.format(inicio)}</strong><span>{mes.format(inicio).replace('.', '')}</span><span>{anio.format(inicio)}</span>
    </time>}
    <div className="adopter-event__content">
      <span className="adopter-event__status" data-state={estado}>
        {icono === 'calendar' || icono === 'check' ? <PetlyIcon name={icono} /> : <EventoIcon name={icono} />}
        {texto}
      </span>
      <h2 id={`adopter-event-${evento.id}`}>{evento.titulo}</h2>
      {evento.afiche?.png_url && (
        <img className="adopter-event__poster" src={mediaUrl(evento.afiche.png_url)}
          alt={`Afiche de ${evento.titulo}`} loading="lazy" />
      )}
      {evento.descripcion.length > 240 ? <details>
        <summary>Leer descripción</summary><p className="adopter-event__description">{evento.descripcion}</p>
      </details> : <p className="adopter-event__description">{evento.descripcion}</p>}
      <div className="adopter-event__facts">
        {fechasValidas && <div>
          <span><PetlyIcon name="calendar" />{fecha.formatRange(inicio, fin)}</span>
          <span><EventoIcon name="clock" />{hora.format(inicio)} – {hora.format(fin)}</span>
        </div>}
        <div>
          {evento.ubicacion && <span><EventoIcon name="pin" />{evento.ubicacion}</span>}
          {evento.albergue_nombre && <span><PetlyIcon name="home" />{evento.albergue_nombre}</span>}
          {evento.contacto_publico && <span><EventoIcon name="phone" />{evento.contacto_publico}</span>}
        </div>
      </div>
      {fechasValidas && (estado === 'programado' || estado === 'activo') && (
        <button type="button" className="secondary" onClick={() => descargarCalendario(evento)}>
          Agregar al calendario
        </button>
      )}
    </div>
  </article>;
}

export default function EventosAdoptantePage() {
  const { hash } = useLocation();
  const eventoId = /^#evento-[1-9]\d*$/.test(hash) ? Number(hash.slice(8)) : null;
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [vista, setVista] = useState<'proximos' | 'finalizados'>('proximos');
  const [busqueda, setBusqueda] = useState('');
  const [busquedaAbierta, setBusquedaAbierta] = useState(false);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const contenedorBusqueda = useRef<HTMLDivElement>(null);
  const botonBusqueda = useRef<HTMLButtonElement>(null);
  const devolverFoco = useRef(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (busquedaAbierta) campoBusqueda.current?.focus();
    else if (devolverFoco.current) {
      botonBusqueda.current?.focus();
      devolverFoco.current = false;
    }
  }, [busquedaAbierta]);

  useEffect(() => {
    if (!busquedaAbierta) return;

    function cerrarAlPulsarFuera(event: MouseEvent) {
      if (!(event.target instanceof Node) || contenedorBusqueda.current?.contains(event.target)) return;
      setBusqueda('');
      setBusquedaAbierta(false);
    }

    // Detect outside clicks before React replaces the search trigger with the input.
    document.addEventListener('click', cerrarAlPulsarFuera, true);
    return () => document.removeEventListener('click', cerrarAlPulsarFuera, true);
  }, [busquedaAbierta]);

  function cerrarBusqueda() {
    devolverFoco.current = true;
    setBusqueda('');
    setBusquedaAbierta(false);
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function cargar() {
      setLoading(true);
      setError('');
      const items: Evento[] = [];
      try {
        let page = 1;
        let next = false;
        do {
          const result = await django<PaginaEventos>(`/api/eventos/?historial=1&page=${page++}`, { signal });
          if (signal.aborted) return;
          items.push(...(Array.isArray(result) ? result : result.results));
          next = !Array.isArray(result) && Boolean(result.next);
        } while (next);
        setEventos(items);
        const seleccionado = items.find(evento => evento.id === eventoId);
        if (seleccionado) {
          const estado = estadoEvento(seleccionado, Date.now());
          setVista(estado === 'activo' || estado === 'programado' ? 'proximos' : 'finalizados');
          setBusqueda('');
          setBusquedaAbierta(false);
        }
      } catch (cause) {
        if (!signal.aborted) setError(errorMessage(cause));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void cargar();
    return () => controller.abort();
  }, [revision, eventoId]);

  useEffect(() => {
    if (!loading && eventoId) document.getElementById(`evento-${eventoId}`)?.focus();
  }, [loading, eventoId]);

  const ahora = Date.now();
  const registros = eventos.map(evento => ({ evento, estado: estadoEvento(evento, ahora) }));
  const proximos = registros.filter(({ estado }) => estado === 'activo' || estado === 'programado');
  const finalizados = registros.filter(({ estado }) => estado === 'finalizado' || estado === 'cancelado');
  const normalizar = (valor: string) => valor.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-PE');
  const consulta = normalizar(busqueda.trim());
  const visibles = (vista === 'proximos' ? proximos : finalizados)
    .filter(({ evento }) => normalizar(`${evento.titulo} ${evento.albergue_nombre}`).includes(consulta))
    .sort((a, b) => (vista === 'proximos' ? 1 : -1) * (Date.parse(a.evento.inicio) - Date.parse(b.evento.inicio)));

  return <section className="adopter-events" aria-labelledby="adopter-events-title">
    <header className="adopter-events__header">
      <span><PetlyIcon name="calendar" /></span>
      <div>
        <h1 id="adopter-events-title">Eventos de adopción</h1>
        <p>Descubre actividades y encuentros de la comunidad Petly.</p>
      </div>
    </header>
    <div className="adopter-events__toolbar">
      <div className="adopter-events__filters" role="group" aria-label="Filtrar eventos por estado">
        <button type="button" aria-pressed={vista === 'proximos'} onClick={() => setVista('proximos')}>Próximos ({proximos.length})</button>
        <button type="button" aria-pressed={vista === 'finalizados'} onClick={() => setVista('finalizados')}>Finalizados ({finalizados.length})</button>
      </div>
      <div className="adopter-events__tools" onKeyDown={event => {
        if (busquedaAbierta && event.key === 'Escape') {
          event.preventDefault();
          cerrarBusqueda();
        }
      }}>
        {busquedaAbierta ? <div ref={contenedorBusqueda} className="adopter-events__search">
          <EventoIcon name="search" />
          <input ref={campoBusqueda} type="search" aria-label="Buscar evento o albergue"
            value={busqueda} onChange={event => setBusqueda(event.target.value)} placeholder="Buscar evento…" />
          <button type="button" className="adopter-events__search-close" aria-label="Cerrar búsqueda" onClick={cerrarBusqueda}>
            <EventoIcon name="close" />
          </button>
        </div> : <button ref={botonBusqueda} type="button" className="secondary adopter-events__search-open"
          aria-label="Buscar evento o albergue" onClick={() => setBusquedaAbierta(true)}><EventoIcon name="search" /></button>}
        <button type="button" className="secondary adopter-events__refresh" aria-label="Actualizar eventos"
          disabled={loading} onClick={() => setRevision(value => value + 1)}>
          <EventoIcon name="refresh" />{!busquedaAbierta && 'Actualizar'}
        </button>
      </div>
    </div>
    <Feedback error={error} />
    {loading ? <p role="status">Cargando eventos…</p> : <>
      {visibles.map(({ evento, estado }) => <TarjetaEvento key={evento.id} evento={evento} estado={estado} />)}
      {!error && visibles.length === 0 && <div className="adopter-events__empty" role="status">
        <PetlyIcon name="calendar" />
        <p>{consulta ? 'No encontramos eventos que coincidan con tu búsqueda.'
          : vista === 'proximos' ? 'No hay próximos eventos.' : 'No hay eventos finalizados ni cancelados.'}</p>
      </div>}
    </>}
    <p className="adopter-events__timezone"><EventoIcon name="info" />Todos los horarios corresponden a Lima, Perú.</p>
  </section>;
}
