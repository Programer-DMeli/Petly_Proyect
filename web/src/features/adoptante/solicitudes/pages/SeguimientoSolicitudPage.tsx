import FotosHogar from '../../../../components/FotosHogar';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage, spring } from '../../../../services/http';
import { avisosConectados, observarAvisos } from '../../../../services/avisosEnVivo';
import { INTERVALO_AVISOS_MS } from '../../../../services/notificacionesApi';
import type { ContratoAdopcion, SeguimientoSolicitud } from '../../../../services/types';
import OpinionesAlbergue from '../../../shared/OpinionesAlbergue';
import FirmaContratoPanel from '../../../contratos/components/FirmaContratoPanel';
import './seguimiento-solicitud.css';

const estadoLabel: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  OBSERVADA: 'Observada',
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
  CANCELADA: 'Cancelada',
  ENTREGADA: 'Entregada',
};

const estadoDescripcion: Record<string, string> = {
  PENDIENTE: 'En espera de que el albergue revise tu solicitud.',
  OBSERVADA: 'El albergue dejó observaciones. Puedes consultarlas en el historial.',
  APROBADA: 'El albergue aprobó tu solicitud.',
  RECHAZADA: 'El albergue rechazó tu solicitud. Consulta el motivo en el historial.',
  CANCELADA: 'Esta solicitud quedó cancelada.',
  ENTREGADA: 'La entrega de la mascota quedó registrada.',
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Lima',
  }).format(date);
}

export default function SeguimientoSolicitudPage() {
  const { solicitudId } = useParams();
  const state = useLocation().state as { recienEnviada?: boolean } | null;
  const [seguimiento, setSeguimiento] = useState<SeguimientoSolicitud | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [contrato, setContrato] = useState<ContratoAdopcion | null>(null);
  const [contratoLoading, setContratoLoading] = useState(false);
  const [contratoError, setContratoError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const id = Number(solicitudId);

    if (!Number.isSafeInteger(id) || id < 1) {
      setSeguimiento(null);
      setError('El número de solicitud no es válido.');
      setLoading(false);
      return () => controller.abort();
    }

    setLoading(true);
    setError('');
    setSeguimiento(actual => actual?.solicitudId === id ? actual : null);

    let pendiente = false;
    let refrescarDespues = false;
    async function consultar() {
      if (pendiente) {
        refrescarDespues = true;
        return;
      }
      pendiente = true;
      try {
        const datos = await spring<SeguimientoSolicitud>(`/api/solicitudes/${id}/seguimiento`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!controller.signal.aborted) {
          setSeguimiento(datos);
          setError('');
        }
      } catch (reason) {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      } finally {
        pendiente = false;
        if (!controller.signal.aborted) {
          setLoading(false);
          if (refrescarDespues) {
            refrescarDespues = false;
            void consultar();
          }
        }
      }
    }

    const actualizar = () => { if (!document.hidden && !avisosConectados()) void consultar(); };
    const dejarDeObservar = observarAvisos(evento => {
      if (evento.tipo === 'sincronizar' || (evento.tipo === 'avisos' && evento.solicitudes.includes(id))) void consultar();
    });
    void consultar();
    const timer = window.setInterval(actualizar, INTERVALO_AVISOS_MS);
    const alVolver = () => { if (!document.hidden) void consultar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      controller.abort();
      dejarDeObservar();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [solicitudId, refresh]);

  const contratoRegistrado = Boolean(seguimiento?.eventos.some(evento =>
    ['CONTRATO_GENERADO', 'CONTRATO_ENVIADO', 'CONTRATO_FIRMADO'].includes(evento.tipo),
  ));
  useEffect(() => {
    const id = Number(solicitudId);
    if (!contratoRegistrado || !Number.isSafeInteger(id) || id < 1) {
      setContrato(null);
      setContratoError('');
      return;
    }
    const controller = new AbortController();
    setContratoLoading(true);
    setContratoError('');
    void django<{ results: ContratoAdopcion[] } | ContratoAdopcion[]>(`/api/contratos/?solicitud_id=${id}`, {
      signal: controller.signal,
      cache: 'no-store',
    }).then(resultado => {
      if (controller.signal.aborted) return;
      const contratos = Array.isArray(resultado) ? resultado : resultado.results;
      setContrato(contratos.find(item => item.solicitud_id === id) ?? null);
    }).catch(reason => {
      if (!controller.signal.aborted) {
        setContrato(null);
        setContratoError(errorMessage(reason));
      }
    }).finally(() => {
      if (!controller.signal.aborted) setContratoLoading(false);
    });
    return () => controller.abort();
  }, [solicitudId, contratoRegistrado, refresh]);

  const eventos = [...(seguimiento?.eventos ?? [])]
    .sort((first, second) => Date.parse(first.ocurrido_en) - Date.parse(second.ocurrido_en));
  const fechaSolicitud = seguimiento?.fechasClave?.solicitudCreada
    ?? eventos.find(evento => evento.tipo === 'SOLICITUD_CREADA')?.ocurrido_en;
  const actualizarHistorial = () => setRefresh(value => value + 1);

  return (
    <section className="solicitud-tracking" aria-labelledby="solicitud-tracking-title">
      <header className="solicitud-tracking__hero">
        <img src="/images/admin-inicio-adopciones.png" width="2172" height="724" alt="" />
        <div className="solicitud-tracking__hero-copy">
          <nav aria-label="Ubicación de la solicitud" className="solicitud-tracking__breadcrumb">
            <Link to="/adoptante/solicitudes"><PetlyIcon name="home" /> Mis solicitudes</Link>
            <PetlyIcon name="right" />
            <span aria-current="page">Seguimiento de solicitud</span>
          </nav>
          <h1 id="solicitud-tracking-title">Seguimiento de solicitud</h1>
          <p>Consulta el estado y el historial de cambios de tu solicitud.</p>
        </div>
      </header>

      {state?.recienEnviada === true && <Feedback success="Solicitud enviada al albergue." />}
      {loading && <p className="solicitud-tracking__feedback" role="status">Cargando el historial de tu solicitud…</p>}
      {error && (
        <div className="solicitud-tracking__feedback">
          <p className="feedback error" role="alert">{error}</p>
          <button type="button" className="secondary" onClick={actualizarHistorial}>Reintentar</button>
        </div>
      )}

      {seguimiento && (
        <>
          <section className="solicitud-tracking__summary" aria-labelledby="solicitud-tracking-summary">
            <div className="solicitud-tracking__identity">
              <span className="solicitud-tracking__request-icon" aria-hidden="true">
                <PetlyIcon name="file" />
                <PetlyIcon name="paw" />
              </span>
              <div>
                <h2 id="solicitud-tracking-summary">Solicitud #{seguimiento.solicitudId}</h2>
                <div className="solicitud-tracking__status" aria-live="polite">
                  <span className="visually-hidden">Estado actual</span>
                  <span className="tracking-badge" data-status={seguimiento.estadoActual}>
                    <PetlyIcon name={seguimiento.estadoActual === 'PENDIENTE' ? 'clock' : 'info'} />
                    {estadoLabel[seguimiento.estadoActual] ?? seguimiento.estadoActual}
                  </span>
                  {estadoDescripcion[seguimiento.estadoActual] && <p>{estadoDescripcion[seguimiento.estadoActual]}</p>}
                </div>
              </div>
            </div>
            <div className="solicitud-tracking__date">
              <PetlyIcon name="calendar" />
              <div>
                <span>Fecha de solicitud</span>
                {fechaSolicitud ? <time dateTime={fechaSolicitud}>{formatDate(fechaSolicitud)}</time>
                  : <span>Sin fecha registrada</span>}
              </div>
            </div>
          </section>

          <section className="solicitud-tracking__history" aria-labelledby="solicitud-tracking-history">
            <h2 id="solicitud-tracking-history"><PetlyIcon name="clock" /> Historial de cambios</h2>
            <div className="solicitud-tracking__history-body">
              {eventos.length === 0 ? (
                <p className="tracking-empty">
                  Aún no hay eventos registrados para esta solicitud. Vuelve a consultar más tarde para ver si el albergue actualizó su estado.
                </p>
              ) : (
                <ol className="tracking-timeline">
                  {eventos.map((evento, index) => (
                    <li
                      className={`tracking-timeline__event${index === eventos.length - 1 ? ' tracking-timeline__event--latest' : ''}`}
                      key={evento.id}
                    >
                      <span className="tracking-timeline__marker" aria-hidden="true" />
                      <span className="solicitud-tracking__event-icon">
                        <PetlyIcon name={evento.tipo === 'SOLICITUD_CREADA' ? 'user' : 'settings'} />
                      </span>
                      <div>
                        <time className="tracking-timeline__date" dateTime={evento.ocurrido_en}>{formatDate(evento.ocurrido_en)}</time>
                        <strong>{evento.tipo_display || estadoLabel[evento.estado_nuevo ?? ''] || evento.tipo}</strong>
                        {evento.descripcion && <p className="tracking-timeline__reason">{evento.descripcion}</p>}
                        {evento.tipo === 'CONTRATO_GENERADO' && <div className="tracking-contract-action">
                          {contratoLoading ? <p role="status">Cargando la previsualización del contrato…</p>
                            : contratoError ? <div role="alert"><p>No se pudo cargar el contrato: {contratoError}</p>
                              <button type="button" className="secondary" onClick={actualizarHistorial}>Volver a intentar</button></div>
                            : contrato?.modo_firma === 'CODIGO'
                              ? <FirmaContratoPanel
                                contrato={contrato}
                                role="ADOPTANTE"
                                buttonLabel="Firmar contrato"
                                onChange={actualizado => setContrato(actualizado)}
                              />
                              : contrato?.url_firma
                                ? <a className="button" href={contrato.url_firma} target="_blank" rel="noreferrer">Firmar contrato</a>
                                : <><p>El contrato se está preparando. Vuelve a consultar en un momento.</p>
                                  <button type="button" className="secondary" onClick={actualizarHistorial}>Actualizar contrato</button></>}
                          {!contratoLoading && !contratoError && contrato?.modo_firma === 'CODIGO'
                            && !contrato.firmas?.some(firma => firma.rol === 'ADOPTANTE' && firma.firmado)
                            && <p className="tracking-contract-action__hint">Revisa la versión vigente y solicita tu código privado para firmar. Lo recibirás en Notificaciones.</p>}
                        </div>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              <section className="solicitud-tracking__photos" aria-labelledby="solicitud-tracking-photos">
                <h3 id="solicitud-tracking-photos"><PetlyIcon name="lock" /> Fotos privadas del hogar</h3>
                <p>Consulta las fotos que adjuntaste a esta solicitud.</p>
                <span className="solicitud-tracking__photos-decoration" aria-hidden="true"><PetlyIcon name="home" /></span>
                <FotosHogar key={seguimiento.solicitudId} solicitudId={seguimiento.solicitudId}>
                  <PetlyIcon name="image" /> Consultar fotos
                </FotosHogar>
              </section>
            </div>
          </section>

          {seguimiento.estadoActual === 'ENTREGADA' && (
            <div className="feedback success">
              <strong>{seguimiento.cerradoEn ? 'Cierre de adopción validado' : 'Expediente de adopción abierto'}</strong>
              {' · '}{seguimiento.cerradoEn ? formatDate(seguimiento.cerradoEn) : 'La entrega fue confirmada.'}
              {' '}<Link to={`/adoptante/seguimientos-postadopcion?solicitud=${seguimiento.solicitudId}`}>Ver cronograma posadopción</Link>
            </div>
          )}
          {seguimiento.estadoActual === 'ENTREGADA' && seguimiento.cerradoEn && seguimiento.albergueId > 0 &&
            <OpinionesAlbergue key={seguimiento.albergueId} albergueId={seguimiento.albergueId} />}
        </>
      )}

      <footer className="solicitud-tracking__footer">
        <Link className="button secondary" to="/adoptante/solicitudes">
          <PetlyIcon name="left" /> Volver a Mis solicitudes
        </Link>
        {seguimiento && (
          <button type="button" disabled={loading} onClick={actualizarHistorial}>
            <PetlyIcon name="refresh" /> Actualizar historial
          </button>
        )}
      </footer>
    </section>
  );
}
