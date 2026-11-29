import AdminSectionHeader from '../../../../components/AdminSectionHeader';
import { useCallback, useEffect, useState } from 'react';
import PetlyIcon from '../../../../components/PetlyIcon';
import Feedback from '../../../../components/Feedback';
import { django, downloadDjango, errorMessage, json } from '../../../../services/http';

import './verificaciones-kyc.css';

interface Kyc {
  id: number; dni: string; nombres: string; apellidos: string; estado: string;
  coincide: boolean | null; proveedor: string; referencia_reniec: string;
  fecha_consulta: string | null; error_servicio: string; motivo_revision: string;
  tiene_anverso: boolean; tiene_reverso: boolean;
}
interface Page<T> { results: T[] }

const estados: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  VERIFICADO: 'Verificado',
  PENDIENTE_REVISION: 'Pendiente de revisión',
  APROBADO_MANUAL: 'Aprobado manualmente',
  RECHAZADO_MANUAL: 'Rechazado manualmente',
};

export default function VerificacionesKycAdminPage() {
  const [items, setItems] = useState<Kyc[]>([]);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(true);
  const load = useCallback(async () => {
    setError(''); setBusy(true);
    try {
      const page = await django<Page<Kyc> | Kyc[]>('/api/acceso/verificaciones-kyc/');
      setItems(Array.isArray(page) ? page : page.results);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function decide(item: Kyc, decision: 'APROBADO_MANUAL' | 'RECHAZADO_MANUAL') {
    const motivo = (reasons[item.id] ?? '').trim();
    if (!motivo) { setError('Escribe el motivo de la decisión antes de continuar.'); return; }
    setBusy(true); setError(''); setSuccess('');
    try {
      await django(`/api/acceso/verificaciones-kyc/${item.id}/revision/`, { method: 'POST', body: json({ decision, motivo }) });
      setSuccess(`Caso ${item.dni} actualizado: ${decision === 'APROBADO_MANUAL' ? 'aprobado' : 'rechazado'} manualmente.`);
      await load();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  async function download(item: Kyc, side: 'anverso' | 'reverso') {
    setError('');
    try {
      await downloadDjango(`/api/acceso/verificaciones-kyc/${item.id}/documentos/${side}/`, `dni-${item.dni}-${side}`);
    } catch (e) { setError(errorMessage(e)); }
  }

  return <div className="admin-section-content">
    <AdminSectionHeader
      label="Administración · Seguridad"
      title="Revisión de identidad"
      description="Consulta las verificaciones de identidad y revisa los casos pendientes."
      icon="identity"
    />
    <section className="card admin-kyc" aria-label="Verificaciones de identidad" aria-busy={busy}>
      <div className="admin-kyc__toolbar">
        <button type="button" onClick={() => void load()} disabled={busy}>
          <PetlyIcon name="refresh" /> Actualizar lista
        </button>
      </div>
      <Feedback error={error} success={success} />
      {busy && items.length === 0 && <p role="status" className="admin-kyc__summary">Cargando verificaciones…</p>}
      {!busy && !error && items.length === 0 && <p className="admin-kyc__summary">No hay verificaciones registradas.</p>}
      {items.length > 0 && <div className="admin-kyc__list">
        {items.map(item => <article className="admin-kyc__row" key={item.id} aria-labelledby={'kyc-caso-' + item.id}>
          <div className="admin-kyc__person">
            <span className="admin-kyc__avatar"><PetlyIcon name="user" /></span>
            <div>
              <h2 id={'kyc-caso-' + item.id}>{item.nombres} {item.apellidos}</h2>
              <p className="admin-kyc__identity">
                <span>DNI: {item.dni}</span>
                <span>Estado: <span className="admin-kyc__status" data-estado={item.estado}>
                  {estados[item.estado] ?? item.estado.replaceAll('_', ' ')}
                </span></span>
              </p>
            </div>
          </div>

          <div className="admin-kyc__reniec">
            <span className="admin-kyc__logo"><img src="/images/reniec-logo.png" width="600" height="400" alt="" /></span>
            <p>RENIEC: <strong data-coincide={item.coincide ?? 'sin-resultado'}>
              {item.coincide === null ? 'Sin resultado' : item.coincide ? 'Coincide' : 'No coincide'}
            </strong></p>
            {(item.proveedor || item.fecha_consulta || item.referencia_reniec) && (
              <p className="admin-kyc__reference">{[
                item.proveedor,
                item.fecha_consulta && new Date(item.fecha_consulta).toLocaleString('es-PE'),
                item.referencia_reniec && 'Ref. ' + item.referencia_reniec,
              ].filter(Boolean).join(' · ')}</p>
            )}
          </div>

          <div className="admin-kyc__documents" role="group" aria-label="Documentos del caso">
            {item.tiene_anverso && <button type="button" className="secondary" onClick={() => void download(item, 'anverso')}>
              <PetlyIcon name="download" /> Descargar anverso
            </button>}
            {item.tiene_reverso && <button type="button" className="secondary" onClick={() => void download(item, 'reverso')}>
              <PetlyIcon name="download" /> Descargar reverso
            </button>}
            {!item.tiene_anverso && !item.tiene_reverso && <span>Sin documentos adjuntos</span>}
          </div>

          {(item.error_servicio || item.estado === 'PENDIENTE_REVISION' || item.motivo_revision) && (
            <div className="admin-kyc__review">
              {item.error_servicio && <Feedback error={'Error de servicio: ' + item.error_servicio} />}
              {item.estado === 'PENDIENTE_REVISION' && <>
                <label>Motivo de la decisión
                  <textarea maxLength={500} required value={reasons[item.id] ?? ''}
                    onChange={e => setReasons(current => ({ ...current, [item.id]: e.target.value }))} />
                </label>
                <p className="muted">La decisión manual se registra por separado de la consulta a RENIEC.</p>
                <div className="actions">
                  <button type="button" onClick={() => void decide(item, 'APROBADO_MANUAL')} disabled={busy}>Aprobar manualmente</button>
                  <button type="button" className="secondary" onClick={() => void decide(item, 'RECHAZADO_MANUAL')} disabled={busy}>Rechazar</button>
                </div>
              </>}
              {item.motivo_revision && <p>Decisión manual: {item.motivo_revision}</p>}
            </div>
          )}
        </article>)}
      </div>}
    </section>
  </div>;
}
