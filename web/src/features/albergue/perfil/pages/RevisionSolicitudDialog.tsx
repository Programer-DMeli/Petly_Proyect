import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import PetlyIcon, { type PetlyIconName } from '../../../../components/PetlyIcon';
import Feedback from '../../../../components/Feedback';
import FotosHogar from '../../../../components/FotosHogar';
import { django, errorMessage, json } from '../../../../services/http';
import { seccionesFormularioAdopcion } from '../../../../services/formularioAdopcion';
import type { ContratoAdopcion, EstadoSolicitudAdopcion, Page, SolicitudAdopcion } from '../../../../services/types';
import FirmaContratoPanel from '../../../contratos/components/FirmaContratoPanel';

export type SolicitudAlbergue = SolicitudAdopcion & {
  mascota: number;
  estado_display?: string;
  postulante_nombre: string;
  observaciones_revision: string;
};

type DetalleSolicitud = SolicitudAlbergue & {
  datos_compartidos?: boolean;
  mensaje_postulante?: string;
  respuestas_cuestionario?: Record<string, unknown>;
  estado_revision_veterinaria?: 'PENDIENTE' | 'APTA' | 'OBSERVADA' | 'RECHAZADA';
  observaciones_revision_veterinaria?: string;
  ficha_veterinaria?: Record<string, string | boolean | null> | null;
  fecha_recojo_programado?: string | null;
  entrega_satisfaccion?: number | null;
};

type Decision = Extract<EstadoSolicitudAdopcion, 'APROBADA' | 'RECHAZADA' | 'OBSERVADA'>;
type RevisionVeterinaria = NonNullable<DetalleSolicitud['estado_revision_veterinaria']>;
type DecisionVeterinaria = Exclude<RevisionVeterinaria, 'PENDIENTE'>;
type Hito = 'revisar-veterinaria' | 'programar-recojo' | 'confirmar-entrega';
const estadosVeterinarios = { PENDIENTE: 'Pendiente', APTA: 'Apta', OBSERVADA: 'Observada', RECHAZADA: 'Rechazada' };
const camposVeterinarios: Record<string, string> = {
  esterilizado: 'Esterilización',
  vacunas_al_dia: 'Vacunas al día',
  desparasitado: 'Desparasitación',
  estado_salud_general: 'Estado de salud general',
  necesidades_especiales: 'Necesidades especiales',
};
const iconosFormulario: Record<string, PetlyIconName> = {
  'Datos de contacto': 'identity',
  Vivienda: 'home',
  'Familia y convivencia': 'users',
  'Motivación y experiencia': 'heart',
  'Compromisos de adopción': 'check',
};
const motivoVeterinario = z.object({
  nota: z.string().trim().min(1, 'Escribe el motivo de la observación o el rechazo.').max(1000),
});
const puntuaciones = ['1', '2', '3', '4', '5'] as const;
const confirmacionEntrega = z.object({
  satisfaccion: z.enum(puntuaciones),
  notasEntrega: z.string().max(1000),
  confirmada: z.boolean().refine(valor => valor),
});

function respuesta(valor: unknown) {
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (typeof valor === 'string' && valor.trim()) return valor;
  return typeof valor === 'number' ? String(valor) : 'Sin responder';
}

function RespuestasAdoptante({ solicitud }: { solicitud: DetalleSolicitud }) {
  if (solicitud.datos_compartidos === false) {
    return <p>La autorización vigente del adoptante es necesaria para consultar sus respuestas.</p>;
  }
  const respuestas = solicitud.respuestas_cuestionario ?? {};
  return (
    <div className="adoption-answers">
      {seccionesFormularioAdopcion.map(({ titulo, campos }) => (
        <section className="adoption-section" key={titulo}>
          <h4 className="shelter-inline-title"><PetlyIcon name={iconosFormulario[titulo] ?? 'file'} /> {titulo}</h4>
          <dl className="adoption-fields">
            {campos.map(campo => (
              <div
                key={campo.nombre}
                className={campo.tipo === 'area' ? 'adoption-field--wide' : undefined}
              >
                <dt>{campo.etiqueta}</dt>
                <dd>
                  {respuesta(
                    respuestas[campo.nombre] ??
                      (campo.nombre === 'motivoAdopcion' ? solicitud.mensaje_postulante : undefined)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

export default function RevisionSolicitudDialog({
  id,
  onCerrar,
  onDecision,
}: {
  id: number;
  onCerrar: () => void;
  onDecision: (solicitud: SolicitudAlbergue) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const motivoRef = useRef<HTMLTextAreaElement>(null);
  const operacion = useRef(false);
  const controlVeterinario = useRef<HTMLButtonElement>(null);
  const [solicitud, setSolicitud] = useState<DetalleSolicitud | null>(null);
  const [contrato, setContrato] = useState<ContratoAdopcion | null>(null);
  const [errorContrato, setErrorContrato] = useState('');
  const [cargandoContrato, setCargandoContrato] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const [ultimoHito, setUltimoHito] = useState<Hito | null>(null);
  const [intento, setIntento] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [decisionVeterinaria, setDecisionVeterinaria] = useState<Exclude<DecisionVeterinaria, 'APTA'> | null>(null);
  const { register, handleSubmit, reset, setFocus, formState: { errors } } = useForm<z.infer<typeof motivoVeterinario>>({
    resolver: zodResolver(motivoVeterinario),
    defaultValues: { nota: '' },
  });
  const [fechaRecojo, setFechaRecojo] = useState('');
  const [mensajeRecojo, setMensajeRecojo] = useState('');
  const entrega = useForm<z.infer<typeof confirmacionEntrega>>({
    resolver: zodResolver(confirmacionEntrega),
    defaultValues: { satisfaccion: '5', notasEntrega: '', confirmada: false },
  });
  const satisfaccion = Number(useWatch({ control: entrega.control, name: 'satisfaccion' }));
  const confirmada = useWatch({ control: entrega.control, name: 'confirmada' });
  const contratoListo = contrato?.estado === 'FIRMADO' && contrato.documento_disponible;
  const [refrescarContrato, setRefrescarContrato] = useState(0);
  const ruta = `/api/acceso/solicitudes/${id}/`;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void django<DetalleSolicitud>(ruta, { signal: controller.signal, cache: 'no-store' })
      .then(detalle => {
        if (!controller.signal.aborted) setSolicitud(detalle);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [ruta, intento]);

  const puedeGestionarContrato = solicitud?.estado === 'APROBADA'
    && solicitud.estado_revision_veterinaria === 'APTA'
    && Boolean(solicitud.fecha_recojo_programado);

  useEffect(() => {
    if (!puedeGestionarContrato) return;
    const controller = new AbortController();
    setCargandoContrato(true);
    void django<Page<ContratoAdopcion> | ContratoAdopcion[]>('/api/contratos/?page_size=100', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        const contratos = Array.isArray(result) ? result : result.results;
        setContrato(contratos.find(item => item.solicitud_id === id) ?? null);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setErrorContrato(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargandoContrato(false);
      });
    return () => controller.abort();
  }, [id, puedeGestionarContrato, refrescarContrato]);

  useEffect(() => {
    if (decisionVeterinaria) setFocus('nota');
    else controlVeterinario.current?.focus();
  }, [decisionVeterinaria, setFocus]);

  async function decidir(estado: Decision) {
    if (operacion.current) return;
    const observaciones = motivo.trim();
    if (estado !== 'APROBADA' && !observaciones) {
      setError('Escribe el motivo antes de observar o rechazar la solicitud.');
      motivoRef.current?.focus();
      return;
    }
    operacion.current = true;
    setGuardando(true);
    setError('');
    setExito('');
    try {
      const actualizada = await django<DetalleSolicitud>(ruta + 'cambiar-estado/', {
        method: 'POST',
        body: json({ estado, observaciones_revision: observaciones }),
      });
      setSolicitud(actualizada);
      setMotivo('');
      setExito('Decisión guardada.');
      onDecision(actualizada);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      operacion.current = false;
      setGuardando(false);
    }
  }

  async function actualizarHito(accion: Hito, body: unknown, mensaje: string) {
    if (operacion.current) return false;
    operacion.current = true;
    setUltimoHito(accion);
    setGuardando(true); setError(''); setExito('');
    try {
      const entrega = accion === 'confirmar-entrega';
      const resultado = await django<DetalleSolicitud | { solicitudId: number }>(
        entrega ? `/api/contratos/solicitudes/${id}/entrega/` : ruta + accion + '/',
        { method: 'POST', body: json(body) },
      );
      const actualizada = entrega
        ? await django<DetalleSolicitud>(ruta, { cache: 'no-store' })
        : resultado as DetalleSolicitud;
      setSolicitud(actualizada); setExito(mensaje); onDecision(actualizada);
      return true;
    } catch (cause) { setError(errorMessage(cause)); return false; }
    finally { operacion.current = false; setGuardando(false); }
  }

  async function generarContrato() {
    if (operacion.current) return;
    operacion.current = true;
    setGuardando(true);
    setError(''); setExito(''); setErrorContrato(''); setUltimoHito(null);
    try {
      const generado = await django<ContratoAdopcion>(`/api/contratos/solicitudes/${id}/generar/`, {
        method: 'POST',
        body: json({ modo_firma: 'CODIGO' }),
      });
      setContrato(generado);
      setErrorContrato('');
      setExito('Contrato generado. Continúa con las firmas indicadas.');
    } catch (cause) {
      setErrorContrato(errorMessage(cause));
      // El servidor puede guardar el borrador aunque falte configuración de firma.
      setRefrescarContrato(value => value + 1);
    } finally {
      operacion.current = false;
      setGuardando(false);
    }
  }

  function cerrarObservaciones() {
    setDecisionVeterinaria(null);
    reset();
  }

  function abrirObservaciones(estado: Exclude<DecisionVeterinaria, 'APTA'>, boton: HTMLButtonElement) {
    controlVeterinario.current = boton;
    setError('');
    setExito('');
    setDecisionVeterinaria(estado);
    if (decisionVeterinaria === estado) setFocus('nota');
  }

  async function revisarVeterinaria(estado: DecisionVeterinaria, nota = '') {
    const guardada = await actualizarHito('revisar-veterinaria', {
      estado_revision_veterinaria: estado,
      observaciones_revision_veterinaria: nota,
    }, `Revisión veterinaria guardada: ${estadosVeterinarios[estado].toLowerCase()}.`);
    if (guardada) cerrarObservaciones();
  }

  const revisable = solicitud?.estado === 'PENDIENTE' || solicitud?.estado === 'OBSERVADA';
  function cerrar() {
    if (guardando) return;
    dialogRef.current?.close();
    onCerrar();
  }

  return (
    <dialog
      ref={dialogRef}
      className="adoption-dialog solicitud-detalle"
      aria-labelledby="revision-solicitud-titulo"
      onCancel={event => {
        event.preventDefault();
        cerrar();
      }}
    >
      <header className="adoption-dialog__header">
        <span className="solicitudes-albergue__icono"><PetlyIcon name="file" /></span>
        <div>
          <h2 id="revision-solicitud-titulo">Solicitud de adopción</h2>
          {solicitud && (
            <p className="muted">
              {solicitud.mascota_nombre}
            </p>
          )}
        </div>
        <button className="secondary" type="button" disabled={guardando} onClick={cerrar}>
          Cerrar
        </button>
      </header>
      <div className="adoption-dialog__body">
        {!solicitud ? (
          error ? (
            <>
              <Feedback error={error} />
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setIntento(actual => actual + 1);
                }}
              >
                Reintentar
              </button>
            </>
          ) : (
            <p role="status">Cargando la solicitud…</p>
          )
        ) : (
          <>
            <div className="solicitud-detalle__resumen">
              <div className="solicitud-detalle__estado">
                <span>Estado de la solicitud</span>
                <span className="solicitud-estado" data-estado={solicitud.estado}>{solicitud.estado_display ?? solicitud.estado}</span>
              </div>
              <p><PetlyIcon name="identity" /> <span>{solicitud.postulante_nombre}</span></p>
            </div>
            {!revisable && ultimoHito === null && <Feedback error={error} success={exito} />}
            {solicitud.observaciones_revision && (
              <p className="adoption-comment">
                <strong>Motivo de la última decisión</strong>
                <br />
                {solicitud.observaciones_revision}
              </p>
            )}
            <h3 className="shelter-inline-title"><PetlyIcon name="clipboard" /> Formulario del adoptante</h3>
            <RespuestasAdoptante solicitud={solicitud} />
            {solicitud.estado === 'APROBADA' && <section className="adoption-section shelter-form-panel">
              <h3 className="shelter-inline-title"><PetlyIcon name="pulse" /> Revisión veterinaria</h3>
              <details>
                <summary>Consultar ficha veterinaria de {solicitud.mascota_nombre}</summary>
                {solicitud.ficha_veterinaria ? <dl className="adoption-fields">
                  {Object.entries(solicitud.ficha_veterinaria).filter(([key]) => key !== 'revisada_en').map(([key, value]) =>
                    <div key={key}><dt>{camposVeterinarios[key] ?? key.replaceAll('_', ' ')}</dt><dd>{respuesta(value)}</dd></div>)}
                </dl> : <p>No hay datos veterinarios registrados para esta mascota.</p>}
              </details>
              <p className="solicitud-detalle__estado">Estado veterinario <strong className="solicitud-estado"
                data-estado={solicitud.estado_revision_veterinaria ?? 'PENDIENTE'}>
                {estadosVeterinarios[solicitud.estado_revision_veterinaria ?? 'PENDIENTE']}
              </strong></p>
              {solicitud.observaciones_revision_veterinaria && <p>{solicitud.observaciones_revision_veterinaria}</p>}
              {!solicitud.fecha_recojo_programado && <>
                <div className="actions solicitud-detalle__acciones">
                  <button type="button" disabled={guardando} onClick={event => {
                    controlVeterinario.current = event.currentTarget;
                    void revisarVeterinaria('APTA');
                  }}>
                    <PetlyIcon name="check" /> Mascota apta
                  </button>
                  <button type="button" className="secondary" disabled={guardando}
                    aria-expanded={decisionVeterinaria === 'OBSERVADA'}
                    onClick={event => abrirObservaciones('OBSERVADA', event.currentTarget)}>Observar ficha</button>
                  <button type="button" className="danger" disabled={guardando}
                    aria-expanded={decisionVeterinaria === 'RECHAZADA'}
                    onClick={event => abrirObservaciones('RECHAZADA', event.currentTarget)}>Rechazar aptitud</button>
                </div>
                {decisionVeterinaria && <form className="solicitud-detalle__observaciones" noValidate
                  onSubmit={event => { void handleSubmit(({ nota }) => revisarVeterinaria(decisionVeterinaria, nota))(event); }}>
                  <label htmlFor="solicitud-nota-veterinaria">Observaciones veterinarias</label>
                  <textarea id="solicitud-nota-veterinaria" rows={3} maxLength={1000} disabled={guardando}
                    aria-invalid={!!errors.nota}
                    aria-describedby={errors.nota ? 'solicitud-nota-error' : 'solicitud-nota-ayuda'}
                    {...register('nota')} />
                  {errors.nota ? <p className="shelter-field-error" id="solicitud-nota-error" role="alert">{errors.nota.message}</p>
                    : <p className="muted" id="solicitud-nota-ayuda">Indica el motivo. El adoptante podrá consultarlo en su seguimiento.</p>}
                  <div className="actions solicitud-detalle__acciones">
                    <button type="submit" className={decisionVeterinaria === 'RECHAZADA' ? 'danger' : undefined} disabled={guardando}>
                      {guardando ? 'Guardando…' : decisionVeterinaria === 'OBSERVADA' ? 'Guardar observación' : 'Confirmar rechazo de aptitud'}
                    </button>
                    <button type="button" className="secondary" disabled={guardando} onClick={cerrarObservaciones}>Cancelar</button>
                  </div>
                </form>}
              </>}
              {ultimoHito === 'revisar-veterinaria' && <Feedback error={error} success={exito} />}
            </section>}
            {solicitud.estado === 'APROBADA' && solicitud.estado_revision_veterinaria === 'APTA' && <section className="adoption-section shelter-form-panel">
              <h3 className="shelter-inline-title"><PetlyIcon name="calendar" /> Recojo</h3>
              {solicitud.fecha_recojo_programado && <p>Programado: {new Date(solicitud.fecha_recojo_programado).toLocaleString('es-PE')}</p>}
              <label className="shelter-form-date">Fecha y hora acordada<input type="datetime-local" value={fechaRecojo} disabled={guardando} onChange={e => setFechaRecojo(e.target.value)} /></label>
              <label>Mensaje para coordinar<textarea maxLength={1000} value={mensajeRecojo} disabled={guardando} onChange={e => setMensajeRecojo(e.target.value)} placeholder="Punto de encuentro e indicaciones" /></label>
              <button type="button" disabled={guardando || !fechaRecojo || !mensajeRecojo.trim()} onClick={() => void actualizarHito('programar-recojo', { fecha_recojo_programado: `${fechaRecojo}:00-05:00`, mensaje_recojo: mensajeRecojo }, 'Recojo programado y mensaje enviado al adoptante.')}>{solicitud.fecha_recojo_programado ? 'Actualizar recojo' : 'Programar recojo'}</button>
              {ultimoHito === 'programar-recojo' && <Feedback error={error} success={exito} />}
            </section>}
            {ultimoHito === 'confirmar-entrega' && <Feedback error={error} success={exito} />}
            {solicitud.estado === 'APROBADA' && solicitud.estado_revision_veterinaria === 'APTA' && solicitud.fecha_recojo_programado && <section className="adoption-section shelter-form-panel">
              <h3 className="shelter-inline-title"><PetlyIcon name="check" /> Confirmar entrega</h3>
              <div className="shelter-contract-status" aria-live="polite">
                <h4>Contrato de adopción</h4>
                {errorContrato && <Feedback error={errorContrato} />}
                {cargandoContrato ? <p role="status">Consultando el contrato…</p> : contrato
                  ? <p>Estado: <strong>{contrato.estado_display}</strong></p>
                  : <p>No hay un contrato generado para esta solicitud.</p>}
                {contrato?.url_firma && <a href={contrato.url_firma} target="_blank" rel="noreferrer">Abrir firma electrónica</a>}
                {contrato?.modo_firma === 'CODIGO' && <FirmaContratoPanel contrato={contrato} role="ALBERGUE" onChange={actualizado => {
                  setContrato(actualizado);
                  setRefrescarContrato(value => value + 1);
                }} />}
                {contrato && <button type="button" className="secondary" disabled={guardando || cargandoContrato}
                  onClick={() => setRefrescarContrato(value => value + 1)}>Actualizar estado del contrato</button>}
                {(!contrato || contrato.estado === 'BORRADOR' || contrato.estado === 'ERROR') && <button
                  type="button" className="secondary" disabled={guardando || cargandoContrato}
                  onClick={() => void generarContrato()}
                >{cargandoContrato ? 'Consultando…' : guardando ? 'Procesando…' : contrato ? 'Reintentar envío de firma' : 'Generar contrato'}</button>}
                {contrato?.estado === 'FIRMADO' && !contrato.documento_disponible && <p className="muted">El proveedor confirmó la firma, pero el documento final aún no está disponible.</p>}
              </div>
              {solicitud.entrega_satisfaccion ? <p>Entrega registrada · satisfacción {solicitud.entrega_satisfaccion}/5</p> : <form
                className="solicitud-detalle__entrega"
                onSubmit={event => {
                  event.preventDefault();
                  if (guardando || !contratoListo) return;
                  void entrega.handleSubmit(datos => actualizarHito('confirmar-entrega', {
                    confirma_entrega: datos.confirmada,
                    satisfaccion_entrega: Number(datos.satisfaccion),
                    entrega_observaciones: datos.notasEntrega,
                  }, 'Entrega confirmada. El expediente ya está disponible en Seguimiento.'))(event);
                }}>
                <fieldset className="solicitud-detalle__valoracion" disabled={guardando}>
                  <legend>Satisfacción con la adopción</legend>
                  <div className="solicitud-detalle__estrellas">
                    {puntuaciones.map(valor => <label key={valor}>
                      <input type="radio" value={valor} className="visually-hidden"
                        aria-label={valor === '1' ? '1 estrella' : `${valor} estrellas`}
                        {...entrega.register('satisfaccion')} />
                      <span aria-hidden="true" data-selected={Number(valor) <= satisfaccion}>
                        <PetlyIcon name="star" />
                      </span>
                    </label>)}
                    <span aria-hidden="true">{satisfaccion} de 5</span>
                  </div>
                </fieldset>
                <label>Comentario breve (opcional)<textarea rows={2} maxLength={1000} disabled={guardando} {...entrega.register('notasEntrega')} /></label>
                <label><input type="checkbox" disabled={guardando} {...entrega.register('confirmada')} /> Confirmo que la entrega se realizó y la adopción fue exitosa.</label>
                {!contratoListo
                  ? <p className="muted">Para confirmar la entrega se requiere que el contrato esté firmado y su documento final disponible.</p>
                  : <p className="muted">Contrato firmado y documento final disponible.</p>}
                <button type="submit" disabled={guardando || !confirmada || !contratoListo}>Confirmar entrega y cerrar adopción</button>
              </form>}
            </section>}
            <div className="actions">
              {solicitud.datos_compartidos !== false && <FotosHogar solicitudId={id} />}
              <Link
                className="button secondary"
                to={`/albergue/mensajes?solicitud=${id}&mascota=${solicitud.mascota}`}
              >
                Conversar con el adoptante
              </Link>
            </div>
          </>
        )}
      </div>
      {revisable && (
        <footer className="adoption-dialog__decision shelter-form-panel">
          <h3 className="shelter-inline-title"><PetlyIcon name="clipboard" /> Decisión del albergue</h3>
          <label>
            Motivo de la decisión
            <textarea
              ref={motivoRef}
              maxLength={2000}
              value={motivo}
              disabled={guardando}
              aria-describedby="revision-solicitud-motivo"
              onChange={event => setMotivo(event.target.value)}
            />
          </label>
          <p className="muted" id="revision-solicitud-motivo">
            Obligatorio para observar o rechazar. El adoptante verá el motivo en su seguimiento.
          </p>
          <Feedback error={error} success={exito} />
          <div className="actions">
            <button type="button" disabled={guardando} onClick={() => void decidir('APROBADA')}>
              Aprobar
            </button>
            {solicitud?.estado === 'PENDIENTE' && (
              <button
                type="button"
                className="secondary"
                disabled={guardando}
                onClick={() => void decidir('OBSERVADA')}
              >
                Observar
              </button>
            )}
            <button
              type="button"
              className="danger"
              disabled={guardando}
              onClick={() => void decidir('RECHAZADA')}
            >
              Rechazar
            </button>
          </div>
        </footer>
      )}
    </dialog>
  );
}
