import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { errorMessage, spring, django, downloadDjango, mediaUrl } from '../../../../services/http';
import { formatAge } from '../../../../services/formatAge';
import type { ContratoAdopcion, EstadoSolicitudAdopcion, Pet, SolicitudAdopcion } from '../../../../services/types';
import AlertaClinicaAdoptante from './AlertaClinicaAdoptante';
import OpinionesAlbergue from '../../../shared/OpinionesAlbergue';
import FirmaContratoPanel from '../../../contratos/components/FirmaContratoPanel';
import './solicitudes-adoptante.css';

type Page<T> = T[] | { results: T[] };

const states: Record<EstadoSolicitudAdopcion, { label: string; filter: string; detail: string }> = {
  PENDIENTE: { label: 'Pendiente', filter: 'Pendientes', detail: 'En espera de respuesta del albergue.' },
  OBSERVADA: { label: 'Con observaciones', filter: 'En evaluación', detail: 'Revisa el seguimiento para ver las observaciones del albergue.' },
  APROBADA: { label: 'Aprobada', filter: 'Aprobadas', detail: 'El albergue aprobó tu solicitud.' },
  RECHAZADA: { label: 'Rechazada', filter: 'Rechazadas', detail: 'Consulta el seguimiento para ver el resultado.' },
  CANCELADA: { label: 'Cancelada', filter: 'Canceladas', detail: 'Esta solicitud ya está cerrada.' },
  ENTREGADA: { label: 'Entregada', filter: 'Entregadas', detail: 'La entrega de la mascota quedó registrada.' },
};
const filters = ['all', ...Object.keys(states) as EstadoSolicitudAdopcion[]] as const;

const requestIcons = {
  refresh: 'M20 7v5h-5M4 17v-5h5m11 0a8 8 0 0 0-14-5M4 12a8 8 0 0 0 14 5',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14m-8 4v6m4-6v6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  sex: 'M20 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM14 16v6m-3-3h6',
} as const;

function RequestIcon({ name }: { name: keyof typeof requestIcons }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={requestIcons[name]} /></svg>;
}

function RequestPhoto({ source, name }: { source?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return <div className="adoption-request__photo">
    {source && !failed
      ? <img src={mediaUrl(source)} alt={name} loading="lazy" onError={() => setFailed(true)} />
      : <PetlyIcon name="paw" />}
  </div>;
}

export default function SolicitudesAdoptantePage() {
  const [items, setItems] = useState<SolicitudAdopcion[]>([]);
  const [pets, setPets] = useState<Record<number, Pet>>({});
  const [filter, setFilter] = useState<typeof filters[number]>('all');
  const [contracts, setContracts] = useState<ContratoAdopcion[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [downloadingFichaId, setDownloadingFichaId] = useState<number | null>(null);
  const load = useCallback(async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      const [result, contractResult] = await Promise.all([
        spring<Page<SolicitudAdopcion>>('/api/solicitudes'), django<Page<ContratoAdopcion>>('/api/contratos/'),
      ]);
      setItems(Array.isArray(result) ? result : result.results);
      setContracts(Array.isArray(contractResult) ? contractResult : contractResult.results);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load, refresh]);
  useEffect(() => {
    const controller = new AbortController();
    const ids = new Set(items.flatMap(item => item.mascota ? [item.mascota] : []));
    for (const id of ids) {
      void spring<Pet>(`/api/catalogo/${id}`, { signal: controller.signal }).then(pet => {
        if (!controller.signal.aborted && pet?.id === id) setPets(current => ({ ...current, [id]: pet }));
      }).catch(() => {
        if (!controller.signal.aborted) setPets(current => {
          const next = { ...current };
          delete next[id];
          return next;
        });
      });
    }
    return () => controller.abort();
  }, [items]);
  async function downloadContract(contract: ContratoAdopcion) {
    try { await downloadDjango(`/api/contratos/${contract.public_id}/descargar/`, `contrato-adopcion-${contract.solicitud_id}.pdf`); }
    catch (e) { setError(errorMessage(e)); }
  }
  async function downloadFicha(solicitudId: number) {
    setDownloadingFichaId(solicitudId);
    setError('');
    try {
      await downloadDjango(
        `/api/acceso/solicitudes/${solicitudId}/ficha-veterinaria/`,
        `ficha_veterinaria_solicitud_${solicitudId}.pdf`,
      );
    } catch (e) {
      setError(`No se pudo descargar la ficha veterinaria. ${errorMessage(e)}`);
    } finally {
      setDownloadingFichaId(null);
    }
  }
  async function cancelRequest(item: SolicitudAdopcion) {
    const confirmar = window.confirm(
      `¿Deseas cancelar la solicitud de ${item.mascota_nombre || `la solicitud #${item.id}`}? Esta acción no se puede deshacer.`
    );
    if (!confirmar) return;
    setCancellingId(item.id); setError(''); setSuccess('');
    try {
      const actualizada = await spring<SolicitudAdopcion>(`/api/solicitudes/${item.id}/cancelar`, { method: 'POST' });
      setItems(current => current.map(currentItem => currentItem.id === actualizada.id ? actualizada : currentItem));
      setSuccess(`La solicitud #${actualizada.id} quedó cancelada.`);
    } catch (e) {
      setError(`${errorMessage(e)} Actualiza la lista para consultar el estado actual.`);
    } finally {
      setCancellingId(null);
    }
  }
  const visible = filter === 'all' ? items : items.filter(item => item.estado === filter);
  return <section className="adoption-requests" aria-labelledby="adoption-requests-title">
    <header className="adoption-requests__header">
      <span><PetlyIcon name="file" /></span>
      <div>
        <h1 id="adoption-requests-title">Mis solicitudes</h1>
        <p>Aquí puedes gestionar y dar seguimiento a tus solicitudes de adopción.</p>
      </div>
    </header>
    <Feedback error={error} success={success} />
    <div className="adoption-requests__toolbar">
      <div role="group" aria-label="Filtrar por estado" className="adoption-requests__filters">
        {filters.map(value => {
          const count = value === 'all' ? items.length : items.filter(item => item.estado === value).length;
          if ((value === 'CANCELADA' || value === 'ENTREGADA') && count === 0 && filter !== value) return null;
          return <button key={value} type="button" aria-pressed={filter === value}
          onClick={() => setFilter(value)}>
          {value === 'all' ? 'Todas' : states[value].filter}
          {' '}({count})
          </button>;
        })}
      </div>
      <button type="button" className="secondary" disabled={busy} onClick={() => setRefresh(v => v + 1)}><RequestIcon name="refresh" />Actualizar</button>
    </div>
    {busy ? <p role="status">Cargando solicitudes…</p> : visible.length === 0
      ? !error && <p className="adoption-request">{items.length === 0 ? 'Aún no has enviado solicitudes.' : 'No hay solicitudes con este estado.'}</p>
      : visible.map(item => {
        const pet = item.mascota ? pets[item.mascota] : undefined;
        const name = item.mascota_nombre || pet?.nombre || `Solicitud #${item.id}`;
        const state = states[item.estado];
        return <article className="adoption-request" key={item.id}>
        <div className="adoption-request__overview">
          <div className="adoption-request__portrait">
            <RequestPhoto key={pet?.fotografiaUrl ?? ''} source={pet?.fotografiaUrl} name={name} />
            {pet?.fotografiaUrl && <span className="adoption-request__heart"><PetlyIcon name="heart" /></span>}
          </div>
          <div className="adoption-request__details">
            <h2>{name}</h2>
            {pet && <div className="adoption-request__facts">
              {pet.especie && <span><PetlyIcon name="paw" />{pet.especie}</span>}
              {pet.sexo && <span><RequestIcon name="sex" />{pet.sexo}</span>}
              {pet.tamano && <span><PetlyIcon name="ruler" />{pet.tamano}</span>}
              {pet.edadMeses != null && <span><PetlyIcon name="calendar" />{formatAge(pet.edadMeses)}</span>}
            </div>}
            <p><PetlyIcon name="file" /> Solicitado el {new Date(item.fecha_solicitud).toLocaleString('es-PE', { timeZone: 'America/Lima' })}</p>
          </div>
          <div className="adoption-request__status">
            <span className="adoption-request__status-label">Estado de la solicitud</span>
            <strong data-status={item.estado}><RequestIcon name="clock" />{state?.label ?? item.estado}</strong>
            {state && <p>{state.detail}</p>}
          </div>
        </div>
        <div className="adoption-request__actions">
        <Link className="button" to={`/adoptante/solicitudes/${item.id}`}><RequestIcon name="eye" />Ver seguimiento</Link>
        <Link className="button secondary" to={`/adoptante/mensajes?solicitud=${item.id}${item.mascota ? `&mascota=${item.mascota}` : ''}`}>
          <PetlyIcon name="message" />Abrir chat con el albergue
        </Link>
        {['PENDIENTE', 'OBSERVADA'].includes(item.estado) && <button
          type="button" className="danger adoption-request__cancel" disabled={cancellingId !== null}
          onClick={() => void cancelRequest(item)}
        ><RequestIcon name="trash" />{cancellingId === item.id ? 'Cancelando…' : 'Cancelar solicitud'}</button>}
        </div>
        {contracts.filter(contract => contract.solicitud_id === item.id).map(contract => <div key={contract.public_id}>
          <p>Contrato: {contract.estado_display}</p>
          {contract.url_firma && <a href={contract.url_firma} target="_blank" rel="noreferrer">Abrir firma electrónica</a>}
          {contract.documento_disponible && <button className="secondary" onClick={() => void downloadContract(contract)}>Descargar contrato firmado</button>}
          {contract.modo_firma === 'CODIGO' && <FirmaContratoPanel contrato={contract} role="ADOPTANTE" onChange={actualizado => setContracts(current => current.map(item => item.public_id === actualizado.public_id ? actualizado : item))} />}
        </div>)}
        {item.estado === 'ENTREGADA' && <>
          {item.albergue && <OpinionesAlbergue key={item.albergue} albergueId={item.albergue} permitirPublicar={false} />}
          <AlertaClinicaAdoptante solicitudId={item.id} />
          <button type="button" className="secondary" disabled={downloadingFichaId !== null}
            onClick={() => void downloadFicha(item.id)}
          >{downloadingFichaId === item.id ? 'Descargando ficha veterinaria…' : 'Descargar ficha veterinaria'}</button>
        </>}
      </article>;
      })}
  </section>;
}
