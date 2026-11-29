import { useEffect, useId, useState, type FormEvent } from 'react';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { errorMessage, spring } from '../../../../services/http';
import './auditoria.css';

type EventoAuditoria = {
  eventoId: string;
  actorUsuarioId: number | null;
  actorNombre: string | null;
  actorRol: string | null;
  accion: string;
  origen: string;
  recursoTipo: string | null;
  recursoId: string | null;
  ocurridoEn: string;
  detalle?: string | null;
};

type Pagina = {
  content: EventoAuditoria[];
  number: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
};

type Filtros = { actorId: string; accion: string; desde: string; hasta: string };
type ErrorFiltro = { campo: 'actorId' | 'hasta'; mensaje: string };

const FILTROS_VACIOS: Filtros = { actorId: '', accion: '', desde: '', hasta: '' };
const TAMANO_PAGINA = 20;
const FECHA_HORA = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});

function fechaHora(value: string) {
  // Los LocalDateTime de auditoría se registran en la zona operativa de Lima.
  const parsed = new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : value + '-05:00');
  return Number.isNaN(parsed.getTime()) ? value : FECHA_HORA.format(parsed);
}

function DetalleEvento({ detalle }: { detalle: string }) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);

  return <div className="admin-audit__detail">
    <button type="button" className="secondary" aria-expanded={abierto} aria-controls={id}
      onClick={() => setAbierto(value => !value)}>
      {abierto ? 'Ocultar detalles' : 'Ver detalles'}
    </button>
    <p id={id} hidden={!abierto}>{detalle}</p>
  </div>;
}

function FilaEvento({ evento }: { evento: EventoAuditoria }) {
  const idActor = evento.actorUsuarioId == null ? null : 'Usuario #' + evento.actorUsuarioId;
  const nombre = evento.actorNombre?.trim();
  const actor = nombre || idActor || 'Sistema';
  const metadatos = [nombre && idActor, evento.actorRol].filter(Boolean).join(' · ');
  const recurso = [evento.recursoTipo, evento.recursoId && '#' + evento.recursoId].filter(Boolean).join(' ');

  return <tr role="row">
    <td role="cell" data-label="Fecha y hora">
      <time dateTime={evento.ocurridoEn}>{fechaHora(evento.ocurridoEn)}</time>
    </td>
    <td role="cell" data-label="Actor">
      <div className="admin-audit__actor">
        <span className="admin-audit__avatar" aria-hidden="true">{actor.charAt(0).toUpperCase()}</span>
        <div>
          <strong>{actor}</strong>
          {metadatos && <small>{metadatos}</small>}
        </div>
      </div>
    </td>
    <td role="cell" data-label="Acción"><span className="admin-audit__badge">{evento.accion}</span></td>
    <td role="cell" data-label="Origen">
      <span className="admin-audit__badge admin-audit__badge--origin" data-origen={evento.origen}>{evento.origen}</span>
    </td>
    <td role="cell" data-label="Recurso">
      <span>{recurso || '—'}</span>
      {evento.detalle && <DetalleEvento detalle={evento.detalle} />}
    </td>
  </tr>;
}

export default function AuditoriaPage() {
  const [formulario, setFormulario] = useState<Filtros>(FILTROS_VACIOS);
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS);
  const [pagina, setPagina] = useState(0);
  const [resultado, setResultado] = useState<Pagina | null>(null);
  const [acciones, setAcciones] = useState<string[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [errorFiltro, setErrorFiltro] = useState<ErrorFiltro | null>(null);
  const [recarga, setRecarga] = useState(0);
  const errorFiltroId = useId();
  const opcionesAccionId = useId();

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ pagina: String(pagina), tamano: String(TAMANO_PAGINA) });
    Object.entries(filtros).forEach(([campo, valor]) => {
      if (valor) params.set(campo, valor);
    });

    setCargando(true);
    setError('');
    spring<Pagina>('/api/admin/auditoria?' + params.toString(), { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return;
        setResultado(data);
        // La API de auditoría registra acciones de Spring y Django sin un catálogo separado.
        setAcciones(previas => [...new Set([...previas, ...data.content.map(evento => evento.accion)])].sort());
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargando(false);
      });

    return () => controller.abort();
  }, [filtros, pagina, recarga]);

  function editarFiltro(campo: keyof Filtros, valor: string) {
    setFormulario(previo => ({ ...previo, [campo]: valor }));
    if (errorFiltro?.campo === campo || (campo === 'desde' && errorFiltro?.campo === 'hasta')) {
      setErrorFiltro(null);
    }
  }

  function aplicarFiltros(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const actorId = formulario.actorId.trim();
    const idNumerico = /^\d+$/.test(actorId) ? BigInt(actorId) : 0n;
    if (actorId && (idNumerico < 1n || idNumerico > 9223372036854775807n)) {
      setErrorFiltro({ campo: 'actorId', mensaje: 'El ID del actor debe ser un entero positivo válido.' });
      return;
    }
    if (formulario.desde && formulario.hasta && formulario.desde > formulario.hasta) {
      setErrorFiltro({ campo: 'hasta', mensaje: 'La fecha Desde debe ser igual o anterior a Hasta.' });
      return;
    }
    setErrorFiltro(null);
    setPagina(0);
    setFiltros({ ...formulario, actorId: actorId ? idNumerico.toString() : '', accion: formulario.accion.trim() });
  }

  function actualizar() {
    setRecarga(value => value + 1);
  }

  function limpiarFiltros() {
    setFormulario(FILTROS_VACIOS);
    setFiltros(FILTROS_VACIOS);
    setErrorFiltro(null);
    setPagina(0);
    actualizar();
  }

  const total = resultado?.totalElements ?? 0;
  const hayFiltros = Object.values(filtros).some(Boolean);
  const hayEventos = Boolean(resultado?.content.length);

  return <div className="admin-audit">
    <header className="admin-audit__heading">
      <img src="/images/admin-inicio-adopciones.png" alt="" />
      <div className="admin-audit__intro">
        <p className="admin-audit__breadcrumb"><strong>Administración</strong> · Seguridad</p>
        <h1>
          <span className="admin-audit__shield"><PetlyIcon name="shieldLock" /></span>
          Registro de actividad
        </h1>
        <p>Consulta las acciones sensibles registradas en Petly. Este registro es de solo lectura.</p>
      </div>
    </header>

    <section className="admin-audit__panel" aria-labelledby="auditoria-filtros-titulo">
      <div className="admin-audit__toolbar">
        <div>
          <h2 id="auditoria-filtros-titulo"><PetlyIcon name="filter" />Filtrar eventos</h2>
          <p>Busca por identificador del actor, acción y rango de fechas.</p>
        </div>
        <button type="button" onClick={actualizar} disabled={cargando}>
          <PetlyIcon name="refresh" />Actualizar
        </button>
      </div>

      <form className="admin-audit__filters" onSubmit={aplicarFiltros} noValidate>
        <label>
          ID del actor
          <input type="text" inputMode="numeric" value={formulario.actorId} placeholder="Cualquier actor"
            aria-invalid={errorFiltro?.campo === 'actorId'}
            aria-describedby={errorFiltro?.campo === 'actorId' ? errorFiltroId : undefined}
            onChange={event => editarFiltro('actorId', event.target.value)} />
        </label>
        <label>
          Acción
          <input type="search" list={opcionesAccionId} maxLength={80} value={formulario.accion}
            placeholder="Cualquier acción" onChange={event => editarFiltro('accion', event.target.value)} />
        </label>
        <datalist id={opcionesAccionId}>
          {acciones.map(accion => <option key={accion} value={accion} />)}
        </datalist>
        <label>
          Desde
          <input type="date" value={formulario.desde} max={formulario.hasta || undefined}
            onChange={event => editarFiltro('desde', event.target.value)} />
        </label>
        <label>
          Hasta
          <input type="date" value={formulario.hasta} min={formulario.desde || undefined}
            aria-invalid={errorFiltro?.campo === 'hasta'}
            aria-describedby={errorFiltro?.campo === 'hasta' ? errorFiltroId : undefined}
            onChange={event => editarFiltro('hasta', event.target.value)} />
        </label>
        <div className="admin-audit__filter-actions">
          <button type="submit" disabled={cargando}><PetlyIcon name="search" />Aplicar filtros</button>
          <button type="button" className="secondary" onClick={limpiarFiltros} disabled={cargando}>Limpiar</button>
        </div>
      </form>
      {errorFiltro && <p className="feedback error" role="alert" id={errorFiltroId}>{errorFiltro.mensaje}</p>}
    </section>

    <section className="admin-audit__results" aria-labelledby="auditoria-resultados-titulo" aria-busy={cargando}>
      <h2 id="auditoria-resultados-titulo"><PetlyIcon name="clipboard" />Eventos registrados</h2>
      {cargando ? <p className="admin-audit__status" role="status">Cargando actividad…</p>
        : error ? <div className="admin-audit__status">
          <Feedback error={'No se pudieron cargar los eventos. ' + error} />
          <button type="button" className="secondary" onClick={actualizar}>Reintentar</button>
        </div>
        : resultado && <>
          <p className="admin-audit__count" role="status">{total.toLocaleString('es-PE')}
            {total === 1 ? ' evento encontrado' : ' eventos encontrados'}
          </p>
          {hayEventos ? <table className="admin-audit__table" role="table" aria-labelledby="auditoria-resultados-titulo">
            <thead role="rowgroup"><tr role="row">
              <th scope="col" role="columnheader"><PetlyIcon name="calendar" />Fecha y hora</th>
              <th scope="col" role="columnheader"><PetlyIcon name="users" />Actor</th>
              <th scope="col" role="columnheader">Acción</th>
              <th scope="col" role="columnheader">Origen</th>
              <th scope="col" role="columnheader"><PetlyIcon name="file" />Recurso</th>
            </tr></thead>
            <tbody role="rowgroup">{resultado.content.map(evento => <FilaEvento key={evento.eventoId} evento={evento} />)}</tbody>
          </table> : <p className="admin-audit__status">
            {hayFiltros ? 'No hay eventos que coincidan con estos filtros.' : 'Aún no hay eventos registrados.'}
          </p>}
          <nav className="admin-audit__pagination" aria-label="Páginas del registro de actividad">
            <span>Página {resultado.totalPages ? resultado.number + 1 : 1} de {Math.max(resultado.totalPages, 1)}</span>
            <div>
              <button type="button" className="secondary" onClick={() => setPagina(value => value - 1)} disabled={pagina === 0}>
                <PetlyIcon name="left" />Anterior
              </button>
              <button type="button" className="secondary" onClick={() => setPagina(value => value + 1)}
                disabled={resultado.last || !resultado.totalPages}>
                Siguiente<PetlyIcon name="right" />
              </button>
            </div>
          </nav>
        </>}
    </section>
  </div>;
}
