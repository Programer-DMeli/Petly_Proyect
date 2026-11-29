import { useEffect, useState, type FormEvent } from 'react';
import Feedback from '../../../../components/Feedback';
import { django, errorMessage, json } from '../../../../services/http';
import CamposInstitucion, { institucionVacia } from '../../../albergue/perfil/CamposInstitucion';
import { etiquetasAlta, type SolicitudAlta } from '../../../albergue/perfil/altaAlbergue';

const endpoint = '/api/albergues/mi-solicitud-alta/';

export default function AltaAlberguePage() {
  const [solicitud, setSolicitud] = useState<SolicitudAlta | null>();
  const [datos, setDatos] = useState(institucionVacia);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void django<{ solicitud: SolicitudAlta | null }>(endpoint, { signal: controller.signal }).then(respuesta => {
      if (controller.signal.aborted) return;
      setSolicitud(respuesta.solicitud);
      setDatos({ ...institucionVacia, ...respuesta.solicitud?.datos });
    }).catch(causa => {
      if (!controller.signal.aborted) setError(errorMessage(causa));
    });
    return () => controller.abort();
  }, [intento]);

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviando) return;
    setError('');
    setEnviando(true);
    try {
      setSolicitud(await django<SolicitudAlta>(endpoint, { method: 'POST', body: json(datos) }));
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="card admin-form" aria-labelledby="alta-albergue-titulo">
      <h1 id="alta-albergue-titulo">Registrar un albergue</h1>
      <p>Completa la información de tu institución. Tu cuenta seguirá como adoptante durante la revisión.</p>
      <Feedback error={error} />
      {solicitud === undefined && (error ? (
        <button type="button" className="secondary" onClick={() => { setError(''); setIntento(actual => actual + 1); }}>
          Reintentar
        </button>
      ) : <p role="status">Consultando tu solicitud…</p>)}
      {solicitud && (
        <div>
          <p role="status"><strong>{etiquetasAlta[solicitud.estado]}</strong> · {solicitud.datos.nombre}</p>
          {solicitud.estado === 'RECHAZADA' && <p>Motivo del rechazo: {solicitud.motivo}</p>}
          {solicitud.estado === 'APROBADA' && <p>Vuelve a iniciar sesión para abrir el panel de tu albergue.</p>}
        </div>
      )}
      {(solicitud === null || solicitud?.estado === 'RECHAZADA') && (
        <form onSubmit={event => void enviar(event)}>
          <fieldset disabled={enviando}>
            <legend>Información institucional</legend>
            <CamposInstitucion datos={datos} onChange={setDatos} />
            <button type="submit">{enviando ? 'Enviando…' : 'Enviar solicitud'}</button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
