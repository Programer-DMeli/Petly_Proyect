import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage } from '../../../../services/http';
import RevisionSolicitudDialog from './RevisionSolicitudDialog';
import type { SolicitudAlbergue } from './RevisionSolicitudDialog';
import './solicitudes-albergue.css';

type Pagina = { results: SolicitudAlbergue[]; next?: string | null } | SolicitudAlbergue[];
const SOLICITUDES = '/api/acceso/solicitudes/';

export default function SolicitudesPage() {
  const [params] = useSearchParams();
  const idDestacado = Number(params.get('solicitud'));
  const [rows, setRows] = useState<SolicitudAlbergue[]>([]);
  const [pagina, setPagina] = useState(1);
  const [haySiguiente, setHaySiguiente] = useState(false);
  const [actualizar, setActualizar] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [abierta, setAbierta] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: 'no-store' } as const;
    async function cargar() {
      setCargando(true);
      setError('');
      try {
        const datos = await django<Pagina>(`${SOLICITUDES}?vista=resumen&page=${pagina}`, options);
        if (controller.signal.aborted) return;
        const solicitudes = Array.isArray(datos) ? datos : datos.results;
        setRows(solicitudes);
        setHaySiguiente(!Array.isArray(datos) && Boolean(datos.next));

        if (
          pagina === 1 &&
          Number.isSafeInteger(idDestacado) &&
          idDestacado > 0 &&
          !solicitudes.some(item => item.id === idDestacado)
        ) {
          const destacada = await django<SolicitudAlbergue>(
            `${SOLICITUDES}${idDestacado}/?vista=resumen`,
            options
          );
          if (!controller.signal.aborted) setRows([destacada, ...solicitudes]);
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      } finally {
        if (!controller.signal.aborted) setCargando(false);
      }
    }
    void cargar();
    return () => controller.abort();
  }, [idDestacado, pagina, actualizar]);

  useEffect(() => {
    if (!cargando && pagina === 1 && idDestacado > 0) {
      document.getElementById(`solicitud-${idDestacado}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [cargando, idDestacado, pagina]);

  function actualizarFila(solicitud: SolicitudAlbergue) {
    setRows(actuales =>
      actuales.map(item =>
        item.id === solicitud.id
          ? {
              ...item,
              estado: solicitud.estado,
              estado_display: solicitud.estado_display,
              observaciones_revision: solicitud.observaciones_revision,
            }
          : item
      )
    );
  }

  return (
    <section className="solicitudes-albergue" aria-labelledby="solicitudes-albergue-titulo">
      <header className="solicitudes-albergue__hero">
        <span className="solicitudes-albergue__icono"><PetlyIcon name="clipboard" /></span>
        <div>
          <h1 id="solicitudes-albergue-titulo">Solicitudes de adopción</h1>
          <p>Consulta cada solicitud y revisa el estado de la adopción.</p>
        </div>
        <button
          className="secondary"
          type="button"
          disabled={cargando}
          onClick={() => setActualizar(actual => actual + 1)}
        >
          <PetlyIcon name="refresh" /> Actualizar
        </button>
      </header>
      <Feedback error={error} />
      {cargando && <p className="solicitudes-albergue__estado" role="status">Cargando solicitudes…</p>}
      {!cargando && !error && rows.length === 0 && <p className="solicitudes-albergue__estado" role="status">No hay solicitudes para revisar.</p>}
      {!cargando && rows.length > 0 && (
        <div className="solicitudes-albergue__cuadricula">
          {rows.map(row => (
            <article className="solicitudes-albergue__tarjeta" id={`solicitud-${row.id}`} key={row.id}
              aria-labelledby={`solicitud-nombre-${row.id}`} data-destacada={idDestacado === row.id && pagina === 1}>
              <span className="solicitud-estado" data-estado={row.estado}>{row.estado_display ?? row.estado}</span>
              <div>
                <h2 id={`solicitud-nombre-${row.id}`}>{row.mascota_nombre}</h2>
                <p><PetlyIcon name="identity" /> {row.postulante_nombre}</p>
                <p><PetlyIcon name="calendar" /> <time dateTime={row.fecha_solicitud}>
                  {new Date(row.fecha_solicitud).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}
                </time></p>
              </div>
              <button type="button" aria-haspopup="dialog" onClick={() => setAbierta(row.id)}>
                Ver solicitud de adopción <PetlyIcon name="right" />
              </button>
            </article>
          ))}
        </div>
      )}
      {(pagina > 1 || haySiguiente) && (
        <nav className="actions" aria-label="Páginas de solicitudes">
          <button
            type="button"
            className="secondary"
            disabled={cargando || pagina === 1}
            onClick={() => setPagina(actual => actual - 1)}
          >
            Anterior
          </button>
          <span>Página {pagina}</span>
          <button
            type="button"
            className="secondary"
            disabled={cargando || !haySiguiente}
            onClick={() => setPagina(actual => actual + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}
      {abierta !== null && (
        <RevisionSolicitudDialog
          key={abierta}
          id={abierta}
          onCerrar={() => setAbierta(null)}
          onDecision={actualizarFila}
        />
      )}
    </section>
  );
}
