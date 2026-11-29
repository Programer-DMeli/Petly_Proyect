import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import { django, errorMessage, json } from '../../../../services/http';
import type { Page } from '../../../../services/types';
import { etiquetaInstitucion } from '../../../albergue/perfil/CamposInstitucion';
import { etiquetasAlta, type SolicitudAlta } from '../../../albergue/perfil/altaAlbergue';

const endpoint = '/api/albergues/solicitudes-alta/';

function RevisionAlta({ solicitud, onDecision }: { solicitud: SolicitudAlta; onDecision: (solicitud: SolicitudAlta) => void }) {
  const [motivo, setMotivo] = useState('');
  const [ocupada, setOcupada] = useState(false);
  const [error, setError] = useState('');

  async function decidir(estado: 'APROBADA' | 'RECHAZADA') {
    if (ocupada) return;
    setOcupada(true);
    setError('');
    try {
      onDecision(await django<SolicitudAlta>(endpoint + solicitud.id + '/', {
        method: 'PATCH', body: json({
          estado, motivo: estado === 'RECHAZADA' ? motivo.trim() : '', actualizado_en: solicitud.actualizado_en,
        }),
      }));
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      setOcupada(false);
    }
  }

  return (
    <details className="card">
      <summary>{solicitud.datos.nombre} · {etiquetasAlta[solicitud.estado]}</summary>
      <p>Cuenta solicitante: {solicitud.correo}</p>
      <dl>
        {Object.entries(solicitud.datos).filter(([, valor]) => valor !== '').map(([campo, valor]) => (
          <div key={campo}><dt>{etiquetaInstitucion(campo)}</dt><dd>{valor}</dd></div>
        ))}
      </dl>
      {solicitud.motivo && <p>Motivo del rechazo: {solicitud.motivo}</p>}
      {solicitud.albergue_id && <p>Albergue vinculado #{solicitud.albergue_id}</p>}
      {solicitud.estado === 'PENDIENTE' && (
        <fieldset disabled={ocupada}>
          <legend>Decisión</legend>
          <button type="button" onClick={() => void decidir('APROBADA')}>Aprobar solicitud</button>
          <label>
            Motivo de rechazo
            <textarea value={motivo} onChange={event => setMotivo(event.target.value)} maxLength={500} />
          </label>
          <button type="button" className="secondary" disabled={!motivo.trim()} onClick={() => void decidir('RECHAZADA')}>
            Rechazar solicitud
          </button>
        </fieldset>
      )}
      <Feedback error={error} />
    </details>
  );
}

export default function RevisarAltasAlberguesPage() {
  const [pagina, setPagina] = useState(1);
  const [resultado, setResultado] = useState<Page<SolicitudAlta>>();
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void django<Page<SolicitudAlta>>(`${endpoint}?page=${pagina}`, { signal: controller.signal }).then(respuesta => {
      if (!controller.signal.aborted) setResultado(respuesta);
    }).catch(causa => {
      if (!controller.signal.aborted) setError(errorMessage(causa));
    });
    return () => controller.abort();
  }, [intento, pagina]);

  function cambiarPagina(nueva: number) {
    setResultado(undefined);
    setError('');
    setPagina(nueva);
  }

  return (
    <section className="card" aria-labelledby="revision-alta-titulo">
      <Link to="/administracion/albergues">Volver a Albergues y responsables</Link>
      <h1 id="revision-alta-titulo">Solicitudes de alta de albergues</h1>
      <Feedback error={error} />
      {error && <button type="button" onClick={() => { setError(''); setIntento(actual => actual + 1); }}>Reintentar</button>}
      {!resultado && !error && <p role="status">Cargando solicitudes…</p>}
      {resultado?.results.length === 0 && <p>No hay solicitudes de alta.</p>}
      {resultado?.results.map(solicitud => (
        <RevisionAlta key={solicitud.id} solicitud={solicitud} onDecision={actualizada => {
          setResultado(actual => actual && {
            ...actual,
            results: actual.results.map(fila => fila.id === actualizada.id ? actualizada : fila),
          });
        }} />
      ))}
      {!!resultado && (pagina > 1 || resultado.next) && (
        <nav aria-label="Páginas de solicitudes de alta">
          <button type="button" disabled={pagina === 1} onClick={() => cambiarPagina(pagina - 1)}>Anterior</button>
          <button type="button" disabled={!resultado.next} onClick={() => cambiarPagina(pagina + 1)}>Siguiente</button>
        </nav>
      )}
    </section>
  );
}
