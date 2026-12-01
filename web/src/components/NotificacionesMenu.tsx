import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { avisosConectados, observarAvisos } from '../services/avisosEnVivo';
import { errorMessage } from '../services/http';
import { prepararAccesoAlbergue, requiereAccesoAlbergue, roleHome } from '../services/session';
import {
  getAvisos,
  INTERVALO_AVISOS_MS,
  getAlertasCompatibilidadAlbergue,
  marcarAlertaCompatibilidadComoLeida,
  marcarTodasLasAlertasCompatibilidadComoLeidas,
  marcarAvisoComoLeido,
  marcarTodosLosAvisosComoLeidos,
} from '../services/notificacionesApi';
import { fecha as fechaSeguimiento } from '../features/seguimiento/cronogramaDatos';
import { rutaRevisionAlta } from '../features/albergue/perfil/altaAlbergue';
import type { AvisoAdoptante } from '../services/types';
import PetlyIcon from './PetlyIcon';
import IconoNotificacion from './IconoNotificacion';

type AvisoBandeja = Pick<AvisoAdoptante, 'id' | 'solicitud_id' | 'mascota_id' | 'mascota_nombre' |
  'tipo' | 'titulo' | 'mensaje' | 'ocurrido_en' | 'leido_en' | 'seguimiento_id' | 'evento_adopcion_id' | 'publicacion_afiche_id' | 'programado_para' | 'fecha_limite'> &
  Partial<Pick<AvisoAdoptante, 'albergue_nombre' | 'solicitud_alta_id' | 'codigo_firma' | 'codigo_firma_vence_en' | 'codigo_firma_version'>>;

type Props = {
  role: 'ADOPTANTE' | 'ALBERGUE' | 'ADMIN';
  open: boolean;
  onToggle: (button: HTMLButtonElement) => void;
  compact?: boolean;
};

function fecha(value: string) {
  return new Date(value).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function NotificacionesMenu({ role, open, onToggle, compact = false }: Props) {
  const navigate = useNavigate();
  const [bandeja, setBandeja] = useState<{ results: AvisoBandeja[]; no_leidas: number } | null>(null);
  const [habilitacionEnVivo, setHabilitacionEnVivo] = useState(requiereAccesoAlbergue);
  const [loading, setLoading] = useState(!habilitacionEnVivo);
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [soloNoLeidas, setSoloNoLeidas] = useState(false);
  const carga = useRef(0);

  const cargarAvisos = useCallback(async () => {
    if (requiereAccesoAlbergue()) return;
    const version = ++carga.current;
    try {
      const [solicitudes, compatibilidad] = await Promise.all([
        getAvisos(),
        role === 'ALBERGUE' ? getAlertasCompatibilidadAlbergue().catch(() => null) : null,
      ]);
      if (version !== carga.current) return;
      const alertas: AvisoBandeja[] = (compatibilidad?.results ?? []).map(alerta => ({
        id: alerta.id,
        solicitud_id: alerta.solicitudId,
        mascota_id: alerta.mascotaId,
        mascota_nombre: alerta.mascotaNombre,
        tipo: 'COMPATIBILIDAD',
        titulo: `${alerta.porcentaje}% de compatibilidad`,
        mensaje: `${alerta.adoptanteNombre} postuló para ${alerta.mascotaNombre}.`,
        ocurrido_en: `${alerta.ocurridoEn}-05:00`,
        leido_en: alerta.leidoEn,
      }));
      setBandeja({
        results: [...solicitudes.results, ...alertas]
          .sort((a, b) => Date.parse(b.ocurrido_en) - Date.parse(a.ocurrido_en)).slice(0, 30),
        no_leidas: solicitudes.no_leidas + (compatibilidad?.no_leidas ?? 0),
      });
      setError('');
    } catch (cause) {
      if (version === carga.current) setError(errorMessage(cause));
    } finally {
      if (version === carga.current) setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    const actualizar = () => {
      if (!document.hidden && (role === 'ALBERGUE' || !avisosConectados())) void cargarAvisos();
    };
    const dejarDeObservar = role !== 'ALBERGUE' ? observarAvisos(evento => {
      if (evento.tipo === 'albergue-habilitado' && role === 'ADOPTANTE') {
        carga.current++;
        setHabilitacionEnVivo(true);
        setError('');
        setLoading(false);
      } else {
        void cargarAvisos();
      }
    }) : undefined;
    void cargarAvisos();
    const interval = window.setInterval(actualizar, INTERVALO_AVISOS_MS);
    document.addEventListener('visibilitychange', actualizar);
    return () => {
      dejarDeObservar?.();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', actualizar);
      carga.current += 1;
    };
  }, [cargarAvisos, role]);

  useEffect(() => {
    if (open) void cargarAvisos();
  }, [open, cargarAvisos]);

  const noLeidas = habilitacionEnVivo ? 1 : (bandeja?.no_leidas ?? 0);
  const avisos = habilitacionEnVivo ? [] : (bandeja?.results ?? []);
  const avisosVisibles = role === 'ALBERGUE' && soloNoLeidas ? avisos.filter(aviso => !aviso.leido_en) : avisos;

  function diaAviso(value: string) {
    const fechaAviso = new Date(value);
    if (Number.isNaN(fechaAviso.getTime())) return 'Otras fechas';
    const hoy = new Date();
    const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
    if (fechaAviso.toDateString() === hoy.toDateString()) return 'Hoy';
    if (fechaAviso.toDateString() === ayer.toDateString()) return 'Ayer';
    return fechaAviso.toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  async function marcarTodasComoLeidas() {
    if (markingAll || noLeidas === 0) return;
    setMarkingAll(true);
    const operaciones = [marcarTodosLosAvisosComoLeidos()];
    if (role === 'ALBERGUE') operaciones.push(marcarTodasLasAlertasCompatibilidadComoLeidas());
    const resultados = await Promise.allSettled(operaciones);
    await cargarAvisos();
    if (resultados.some(resultado => resultado.status === 'rejected')) {
      setError('No se pudieron marcar todos los avisos como leídos.');
    }
    setMarkingAll(false);
  }

  async function abrirAviso(aviso: AvisoBandeja, destino: string) {
    void navigate(destino);
    if (aviso.leido_en !== null) return;
    try {
      if (aviso.tipo === 'COMPATIBILIDAD') await marcarAlertaCompatibilidadComoLeida(aviso.id);
      else await marcarAvisoComoLeido(aviso.id);
      await cargarAvisos();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  function iniciarSesionAlbergue() {
    prepararAccesoAlbergue();
    void navigate('/acceso', { replace: true });
  }

  return (
    <div className="workspace-dropdown workspace-notifications">
      <button
        type="button"
        className="workspace-notifications__trigger"
        aria-label={`Avisos${noLeidas ? `, ${noLeidas} sin leer` : ''}`}
        aria-expanded={open}
        aria-controls="workspace-notifications-menu"
        onClick={event => onToggle(event.currentTarget)}
      >
        {compact ? <PetlyIcon name="bell" /> : <>
          <span aria-hidden="true">🔔</span>
          <span>Avisos</span>
        </>}
        {noLeidas > 0 && <span className="workspace-notifications__count" aria-label={`${noLeidas} sin leer`}>{noLeidas}</span>}
      </button>
      {open && (
        <div id="workspace-notifications-menu" className={`workspace-menu workspace-menu--notifications${role === 'ALBERGUE' ? ' shelter-notifications' : ''}`}>
          {role === 'ALBERGUE' ? <header className="shelter-notifications__heading"><IconoNotificacion tipo="" /><div><h2>Notificaciones</h2><p>Mantente al día con las novedades de tu albergue.</p></div><span className="shelter-notifications__paw" aria-hidden="true"><PetlyIcon name="paw" /></span></header> : <p>{role === 'ADMIN' ? 'Avisos de administración' : 'Avisos de adopción'}</p>}
          {role === 'ADOPTANTE' && (
            <Link to="/adoptante/mi-perfil/preferencias-notificacion#aviso-mascotas">Configurar avisos de nuevas mascotas</Link>
          )}
          {role === 'ALBERGUE' && <div className="shelter-notifications__filters"><button type="button" aria-pressed={!soloNoLeidas} onClick={() => setSoloNoLeidas(false)}>Todas ({avisos.length})</button><button type="button" aria-pressed={soloNoLeidas} onClick={() => setSoloNoLeidas(true)}>No leídas ({noLeidas})</button>
            <button type="button" className="shelter-notifications__mark" disabled={markingAll || noLeidas === 0} onClick={() => void marcarTodasComoLeidas()}><PetlyIcon name="check" /> {markingAll ? 'Actualizando…' : 'Marcar todas como leídas'}</button></div>}
          {role !== 'ALBERGUE' && noLeidas > 0 && !habilitacionEnVivo && <button
            type="button"
            className="workspace-notifications__mark-all"
            disabled={markingAll}
            onClick={() => void marcarTodasComoLeidas()}
          >
            {markingAll ? 'Actualizando…' : 'Marcar todos como leídos'}
          </button>}
          {habilitacionEnVivo && (
            <button type="button" className="workspace-notifications__item workspace-notifications__item--action is-unread"
              onClick={iniciarSesionAlbergue}>
              <IconoNotificacion tipo="ALTA_ALBERGUE_APROBADA" />
              <strong>Tu cuenta de albergue ya está habilitada</strong>
              <span>Iniciar sesión</span>
            </button>
          )}
          {loading ? <p role="status">Cargando avisos…</p>
            : error ? <p role="alert">No se pudieron cargar los avisos.</p>
              : avisos.length === 0 ? !habilitacionEnVivo && <p>No tienes avisos por ahora.</p>
                : avisosVisibles.length === 0 ? <p>No tienes avisos sin leer.</p> : <div className="workspace-notifications__list">
                  {avisosVisibles.map((aviso, indice) => {
                    const programacion = aviso.tipo === 'SEGUIMIENTO_PROGRAMADO';
                    const nuevaMascota = aviso.tipo === 'NUEVA_MASCOTA' || aviso.tipo === 'NUEVA_COINCIDENCIA';
                    const nuevoEvento = role === 'ADOPTANTE' && aviso.tipo === 'NUEVO_EVENTO_ADOPCION';
                    const publicacion = role === 'ALBERGUE' && aviso.tipo === 'PUBLICACION_LISTA';
                    const alta = role === 'ADMIN' && aviso.tipo === 'ALTA_ALBERGUE_RECIBIDA' && aviso.solicitud_alta_id;
                    const habilitacion = aviso.tipo === 'ALTA_ALBERGUE_APROBADA';
                    const codigoFirma = aviso.tipo === 'CODIGO_FIRMA' && aviso.codigo_firma;
                    const destino = habilitacion ? roleHome('ALBERGUE') : alta
                      ? `${rutaRevisionAlta}?solicitud=${alta}`
                      : publicacion && aviso.publicacion_afiche_id
                      ? `/albergue/publicaciones?pedido=${aviso.publicacion_afiche_id}`
                      : nuevoEvento && aviso.evento_adopcion_id
                      ? `/adoptante/eventos#evento-${aviso.evento_adopcion_id}`
                      : role === 'ALBERGUE' && aviso.solicitud_id
                      ? `/albergue/solicitudes?solicitud=${aviso.solicitud_id}`
                      : aviso.seguimiento_id
                      ? `/adoptante/seguimientos-postadopcion?${programacion ? 'seguimiento' : 'entrega'}=${aviso.seguimiento_id}#seguimiento-${aviso.seguimiento_id}`
                      : nuevaMascota && aviso.mascota_id
                        ? `/adoptante/catalogo${aviso.mascota_nombre ? `?search=${encodeURIComponent(aviso.mascota_nombre)}` : ''}` : null;
                    const clase = `workspace-notifications__item${aviso.leido_en ? '' : ' is-unread'}`;
                    const contenido = <>
                      <IconoNotificacion tipo={aviso.tipo} />
                      <strong>{aviso.titulo}</strong>
                      <p>{aviso.mensaje}</p>
                      {aviso.tipo === 'COMPATIBILIDAD' && <span>Ver solicitud</span>}
                      {aviso.mascota_nombre && aviso.tipo !== 'COMPATIBILIDAD' && <span>Mascota: {aviso.mascota_nombre}</span>}
                      {(nuevaMascota || nuevoEvento) && aviso.albergue_nombre && <span>Albergue: {aviso.albergue_nombre}</span>}
                      {nuevoEvento && <span>Ver evento</span>}
                      {codigoFirma && <><strong className="workspace-notifications__sign-code">{aviso.codigo_firma}</strong>
                        {aviso.codigo_firma_version && <span>Versión: {aviso.codigo_firma_version.slice(0, 16)}</span>}
                        {aviso.codigo_firma_vence_en && <span>Vence: {fecha(aviso.codigo_firma_vence_en)}</span>}
                        <button type="button" className="secondary" onClick={event => { event.stopPropagation(); void navigator.clipboard?.writeText(aviso.codigo_firma!); }}>Copiar código</button>
                      </>}
                      {publicacion && <span>Ver publicación</span>}
                      {!!alta && <span>Revisar solicitud de alta</span>}
                      {habilitacion && <span>{role === 'ADOPTANTE' ? 'Iniciar sesión' : 'Abrir panel del albergue'}</span>}
                      {programacion ? aviso.programado_para && <span>Fecha programada: {fechaSeguimiento(aviso.programado_para)} (Lima)</span>
                        : aviso.fecha_limite && <span>Fecha límite: {fechaSeguimiento(aviso.fecha_limite)} (Lima)</span>}
                      <time dateTime={aviso.ocurrido_en}>{fecha(aviso.ocurrido_en)}</time>
                    </>;
                    const item = codigoFirma ? <article className={`${clase} workspace-notifications__item--action`}>
                      {contenido}<Link to={role === 'ALBERGUE' ? `/albergue/solicitudes?solicitud=${aviso.solicitud_id}` : '/adoptante/solicitudes'}>Abrir contrato en Petly</Link>
                    </article> : destino ? <button type="button" className={`${clase} workspace-notifications__item--action`}
                      onClick={() => {
                        if (habilitacion && role === 'ADOPTANTE') iniciarSesionAlbergue();
                        else void abrirAviso(aviso, destino);
                      }}>{contenido}</button>
                      : <article className={clase}>{contenido}</article>;
                    const dia = diaAviso(aviso.ocurrido_en);
                    const mostrarDia = role === 'ALBERGUE' && (indice === 0 || diaAviso(avisosVisibles[indice - 1].ocurrido_en) !== dia);
                    return <Fragment key={`${aviso.tipo}-${aviso.id}`}>{mostrarDia && <div className="shelter-notifications__day"><span>{dia}</span></div>}{item}</Fragment>;
                  })}
                </div>}
        </div>
      )}
    </div>
  );
}
