import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon, { type PetlyIconName } from '../../../../components/PetlyIcon';
import { django, downloadDjango, errorMessage, json } from '../../../../services/http';
import type { Page } from '../../../../services/types';
import { etiquetaInstitucion, type DatosInstitucion } from '../../../albergue/perfil/datosInstitucion';
import { etiquetasAlta, rutaFotoAlta, type SolicitudAlta } from '../../../albergue/perfil/altaAlbergue';
import './revisar-altas-albergues.css';

const endpoint = '/api/albergues/solicitudes-alta/';
const grupos: { titulo: string; icono: PetlyIconName; campos: (keyof DatosInstitucion)[] }[] = [
  {
    titulo: 'Información institucional', icono: 'building',
    campos: ['nombre', 'direccion', 'telefono', 'email', 'sitio_web', 'capacidad_maxima', 'horario_atencion', 'descripcion', 'foto_url'],
  },
  {
    titulo: 'Responsable del albergue', icono: 'user',
    campos: ['responsable_nombre', 'responsable_email', 'responsable_telefono'],
  },
];

function RevisionAlta({ solicitud, onDecision }: { solicitud: SolicitudAlta; onDecision: (solicitud: SolicitudAlta) => void }) {
  const [motivo, setMotivo] = useState('');
  const [ocupada, setOcupada] = useState(false);
  const [error, setError] = useState('');
  const encabezado = useRef<HTMLElement>(null);

  async function decidir(estado: 'APROBADA' | 'RECHAZADA') {
    if (ocupada) return;
    setOcupada(true);
    setError('');
    try {
      const actualizada = await django<SolicitudAlta>(endpoint + solicitud.id + '/', {
        method: 'PATCH', body: json({
          estado, motivo: estado === 'RECHAZADA' ? motivo.trim() : '', actualizado_en: solicitud.actualizado_en,
        }),
      });
      encabezado.current?.focus();
      onDecision(actualizada);
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      setOcupada(false);
    }
  }

  return (
    <details className="revision-alta__solicitud">
      <summary ref={encabezado}>
        <span>{solicitud.datos.nombre}</span>
        <span className="revision-alta__estado" data-estado={solicitud.estado}>{etiquetasAlta[solicitud.estado]}</span>
      </summary>
      <div className="revision-alta__contenido">
        <p className="revision-alta__cuenta"><strong>Cuenta solicitante</strong> {solicitud.correo}</p>
        {grupos.map(grupo => {
          const campos = grupo.campos.filter(campo => solicitud.datos[campo] != null && solicitud.datos[campo] !== '');
          if (!campos.length) return null;
          return (
            <section className="revision-alta__grupo" key={grupo.titulo}>
              <h2><PetlyIcon name={grupo.icono} /> {grupo.titulo}</h2>
              <dl>
                {campos.map(campo => (
                  <div key={campo} className={campo === 'descripcion' || campo === 'foto_url' ? 'revision-alta__dato-amplio' : undefined}>
                    <dt>{etiquetaInstitucion(campo)}</dt><dd>{solicitud.datos[campo]}</dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
        {solicitud.tiene_foto && (
          <div className="revision-alta__grupo">
            <h2><PetlyIcon name="upload" /> Fotografía</h2>
            <button type="button" className="secondary" onClick={() => {
              setError('');
              void downloadDjango(rutaFotoAlta(solicitud.id), 'foto-del-albergue.jpg')
                .catch(causa => setError(errorMessage(causa)));
            }}>
              Descargar foto del albergue
            </button>
          </div>
        )}
        {solicitud.motivo && <p>Motivo del rechazo: {solicitud.motivo}</p>}
        {solicitud.albergue_id && <p>Albergue vinculado #{solicitud.albergue_id}</p>}
        {solicitud.estado === 'PENDIENTE' && (
          <fieldset className="revision-alta__grupo" disabled={ocupada}>
            <legend><PetlyIcon name="clipboard" /> Decisión</legend>
            <label>
              Motivo de rechazo
              <textarea value={motivo} onChange={event => setMotivo(event.target.value)} maxLength={500} />
            </label>
            <div className="revision-alta__acciones">
              <button type="button" onClick={() => void decidir('APROBADA')}>Aprobar solicitud</button>
              <button type="button" className="secondary" disabled={!motivo.trim()} onClick={() => void decidir('RECHAZADA')}>
                Rechazar solicitud
              </button>
            </div>
          </fieldset>
        )}
        <Feedback error={error} />
      </div>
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
    <section className="card revision-alta" aria-labelledby="revision-alta-titulo">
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
