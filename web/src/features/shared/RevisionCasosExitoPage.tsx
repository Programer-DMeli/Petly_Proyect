import { zodResolver } from '@hookform/resolvers/zod';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import AdminSectionHeader from '../../components/AdminSectionHeader';
import PetlyIcon from '../../components/PetlyIcon';
import { HistoriasPendientesContext, historiasPendientesApi } from '../../services/historiasPendientes';
import Feedback from '../../components/Feedback';
import { django, errorMessage, json } from '../../services/http';
import FotoCasoExitoPrivada, { type FotoCasoExito } from './FotoCasoExitoPrivada';
import './revision-historias.css';

type Role = 'ALBERGUE' | 'ADMIN';
type Decision = 'APROBAR' | 'RECHAZAR';
export type CasoPublicado = {
  id: number;
  mascota_nombre: string;
  historia: string;
  publicado_en: string;
  destacado: boolean;
  fotos: FotoCasoExito[];
};
type CasoPendiente = Pick<CasoPublicado, 'id' | 'mascota_nombre' | 'historia' | 'fotos'> & {
  solicitud_id: number;
  albergue_nombre: string;
  creado_en: string;
};
type Page = { results: CasoPendiente[]; next: string | null };

const API = '/api/contratos/casos-exito/';
const fecha = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'America/Lima' });
const rechazo = z.object({
  motivo: z.string().trim().min(1, 'Escribe el motivo del rechazo antes de continuar.')
    .max(500, 'El motivo debe tener como máximo 500 caracteres.'),
});

function DecisionHistoria({ id, role, ocupada, guardando, onDecision }: {
  id: number;
  role: Role;
  ocupada: boolean;
  guardando: boolean;
  onDecision: (decision: Decision, motivo: string) => Promise<void>;
}) {
  const { register, getValues, handleSubmit, formState: { errors } } =
    useForm<z.infer<typeof rechazo>>({ resolver: zodResolver(rechazo), defaultValues: { motivo: '' } });
  const campo = `motivo-caso-${id}`;
  return <form
    className={role === 'ALBERGUE' ? 'shelter-form-panel historia-decision' : undefined}
    onSubmit={event => { void handleSubmit(({ motivo }) => onDecision('RECHAZAR', motivo))(event); }}
    noValidate
  >
    {role === 'ALBERGUE' && <p className="shelter-inline-title"><PetlyIcon name="clipboard" /> Decisión sobre la historia</p>}
    <label htmlFor={campo}>Motivo del rechazo (obligatorio para rechazar)</label>
    <textarea
      id={campo}
      rows={3}
      maxLength={500}
      aria-invalid={!!errors.motivo}
      aria-describedby={errors.motivo ? `${campo}-error` : undefined}
      disabled={ocupada}
      {...register('motivo')}
    />
    {errors.motivo && <small id={`${campo}-error`} role="alert" className="shelter-field-error">{errors.motivo.message}</small>}
    <div className="actions historia-decision__acciones">
      <button type="button" disabled={ocupada} onClick={() => void onDecision('APROBAR', getValues('motivo').trim())}>
        {guardando ? 'Guardando…' : 'Aprobar y publicar'}
      </button>
      <button type="submit" className="danger" disabled={ocupada}>Rechazar historia</button>
    </div>
  </form>;
}

export default function RevisionCasosExitoPage({ role, onAprobada }: {
  role: Role;
  onAprobada?: (caso: CasoPublicado) => void;
}) {
  const actualizarContador = useContext(HistoriasPendientesContext);
  const encabezadoAdmin = role === 'ADMIN' && !onAprobada;
  const revisionAlbergue = role === 'ALBERGUE' && !onAprobada;
  const Titulo = onAprobada ? 'h2' : 'h1';
  const NombreMascota = onAprobada ? 'h3' : 'h2';
  const titulo = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const operacion = useRef(false);
  const [casos, setCasos] = useState<CasoPendiente[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const cargar = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorCarga('');
    try {
      const resultados: CasoPendiente[] = [];
      let page = 1;
      let next: string | null;
      do {
        const respuesta = await django<Page>(`${historiasPendientesApi}?page=${page}&page_size=100`, { signal });
        resultados.push(...respuesta.results);
        next = respuesta.next;
        page += 1;
      } while (next);
      if (signal?.aborted) return;
      setCasos(resultados);
      if (role === 'ALBERGUE') actualizarContador(resultados.length);
    } catch (cause) {
      if (!signal?.aborted) setErrorCarga(errorMessage(cause));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [actualizarContador, role]);

  useEffect(() => {
    const controller = new AbortController();
    void cargar(controller.signal);
    return () => controller.abort();
  }, [cargar]);

  async function revisar(caso: CasoPendiente, decision: Decision, motivo: string) {
    if (operacion.current) return;
    operacion.current = true;
    setBusyId(caso.id);
    setError('');
    setSuccess('');
    try {
      const revisada = await django<Omit<CasoPublicado, 'publicado_en'> & { publicado_en: string | null }>(`${API}${caso.id}/revisar/`, {
        method: 'POST',
        body: json({ decision, motivo }),
      });
      if (role === 'ALBERGUE') actualizarContador(casos.length - 1);
      setCasos(actuales => actuales.filter(item => item.id !== caso.id));
      if (decision === 'APROBAR' && revisada.publicado_en) {
        onAprobada?.({ ...revisada, publicado_en: revisada.publicado_en });
      }
      setSuccess(decision === 'APROBAR'
        ? `La historia de ${caso.mascota_nombre} fue aprobada y publicada.`
        : `La historia de ${caso.mascota_nombre} fue rechazada.`);
      (titulo.current ?? panel.current)?.focus();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      operacion.current = false;
      setBusyId(null);
    }
  }

  const contenido = <section
    ref={panel}
    className={encabezadoAdmin ? 'admin-stories' : onAprobada ? 'testimonios__panel testimonios__pendientes' : 'card shelter-story-review'}
    aria-labelledby={encabezadoAdmin ? undefined : 'revision-historias-titulo'}
    aria-label={encabezadoAdmin ? 'Historias pendientes de revisión' : undefined}
    tabIndex={encabezadoAdmin ? -1 : undefined}
  >
    <header className={encabezadoAdmin ? 'admin-stories__toolbar' : onAprobada ? 'testimonios__section-header' : 'shelter-story-review__toolbar'}>
      {!encabezadoAdmin && <div>
        {!onAprobada && <p className="eyebrow">Comunidad Petly</p>}
        <Titulo ref={titulo} id="revision-historias-titulo" tabIndex={-1}>
          {onAprobada && <PetlyIcon name="clipboard" />}
          {onAprobada ? 'Historias pendientes de revisión' : 'Revisión de historias de adopción'}
        </Titulo>
        <p className="testimonios__ayuda">Revisa el relato y las fotos antes de publicar.</p>
      </div>}
      <button type="button" className={encabezadoAdmin ? undefined : "secondary"}
        onClick={() => void cargar()} disabled={loading || busyId !== null}>
        <PetlyIcon name="refresh" />
        Actualizar pendientes
      </button>
    </header>
    <Feedback error={errorCarga || error} success={success} />
    {loading && <p className="testimonios__estado" role="status">Cargando historias pendientes…</p>}
    {!loading && !errorCarga && casos.length === 0 && (encabezadoAdmin
      ? <div className="admin-stories__empty" role="status">
        <img src="/images/historia-adopcion-mascotas.png" width="1677" height="938" alt="" />
        <span className="admin-stories__paw admin-stories__paw--left" aria-hidden="true"><PetlyIcon name="paw" /></span>
        <span className="admin-stories__paw admin-stories__paw--right" aria-hidden="true"><PetlyIcon name="paw" /></span>
        <h2>No hay historias pendientes de revisión.</h2>
        <p>¡Gracias por ser parte de la comunidad Petly!</p>
        <span className="admin-stories__heart" aria-hidden="true"><PetlyIcon name="heart" /></span>
      </div>
      : <p className="testimonios__estado" role="status">
        {onAprobada && <PetlyIcon name="check" />} No hay historias pendientes de revisión.
      </p>)}
    {casos.length > 0 && <div className={onAprobada ? 'testimonios__tarjetas' : 'list-stack'}>
          {casos.map(caso => <article className={onAprobada ? 'testimonios__tarjeta' : revisionAlbergue ? 'card story-entry' : 'card'} key={caso.id}
            aria-labelledby={`historia-pendiente-${caso.id}`}>
            <div className={revisionAlbergue ? 'story-entry__body' : undefined}>
              <div className="story-entry__content">
                <div className="testimonios__tarjeta-header">
                  <div>
                    <NombreMascota id={`historia-pendiente-${caso.id}`}>{caso.mascota_nombre}</NombreMascota>
                    <div className="testimonios__meta testimonios__meta-pendiente">
                      {!onAprobada && <span>Albergue: {caso.albergue_nombre}</span>}
                      {caso.solicitud_id && <span>Solicitud #{caso.solicitud_id}</span>}
                      {caso.creado_en && <span>Enviada <time dateTime={caso.creado_en}>
                        {fecha.format(new Date(caso.creado_en))}
                      </time></span>}
                    </div>
                  </div>
                </div>
                <p className="case-story">{caso.historia}</p>
              </div>
              {caso.fotos.length > 0 && <div className="story-entry__media">
                <p className="testimonios__meta">Fotos adjuntas ({caso.fotos.length})</p>
                <div className="case-story-photos">
                  {caso.fotos.map((foto, index) => <FotoCasoExitoPrivada key={foto.id} foto={foto}
                    alt={`Foto ${index + 1} de la historia de ${caso.mascota_nombre}`} />)}
                </div>
              </div>}
            </div>
            <DecisionHistoria id={caso.id} role={role} ocupada={loading || busyId !== null}
              guardando={busyId === caso.id} onDecision={(decision, motivo) => revisar(caso, decision, motivo)} />
          </article>)}
        </div>}
  </section>;

  return encabezadoAdmin ? <div className="admin-section-content">
    <AdminSectionHeader
      label="Administración · Comunidad Petly"
      title="Revisión de historias"
      description="Revisa el relato y las fotos antes de publicar. Las historias rechazadas no aparecen en la sección pública."
      icon="book"
    />
    {contenido}
  </div> : contenido;
}
