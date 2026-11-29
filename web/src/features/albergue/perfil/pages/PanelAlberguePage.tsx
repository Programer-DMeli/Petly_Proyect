import { Navigate, useLocation } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import Feedback from '../../../../components/Feedback';
import { django, errorMessage } from '../../../../services/http';
import type { Profile } from '../../../../services/types';
import MascotasPanel from './MascotasPanel';
import { getShelterSection, shelterProfilePath } from '../shelterHomeRoute';

export default function PanelAlberguePage() {
  const { search, hash } = useLocation();
  switch (getShelterSection(search)) {
    case 'perfiles':
      return <PerfilesCompartidos />;
    case 'mascotas':
      return <MascotasPanel />;
    default:
      return <Navigate to={{ pathname: shelterProfilePath, hash }} replace />;
  }
}

function PerfilesCompartidos() {
  const [profiles, setProfiles] = useState<{ adoptanteId: number; correo: string }[]>([]);
  const [selected, setSelected] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const load = useCallback(async () => {
    setBusy(true);
    setSelected(null);
    setError('');
    try {
      setProfiles(await django('/api/acceso/perfiles-compartidos/'));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function show(id: number, correo: string) {
    setBusy(true);
    setSelected(null);
    setError('');
    try {
      setSelected(await django<Profile>(`/api/acceso/perfiles-compartidos/${id}/`));
      setName(correo);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <h1>Perfiles autorizados</h1>
      <p className="muted">
        La autorización se comprueba en cada consulta. No representa una solicitud de adopción.
      </p>
      <Feedback error={error} />
      <button disabled={busy} onClick={() => void load()}>
        Actualizar autorizaciones
      </button>
      {profiles.length === 0 && !busy && <p>No hay perfiles autorizados.</p>}
      {profiles.map(p => (
        <div className="list-row" key={p.adoptanteId}>
          <span>{p.correo}</span>
          <button disabled={busy} onClick={() => void show(p.adoptanteId, p.correo)}>
            Consultar perfil
          </button>
        </div>
      ))}
      {selected && (
        <article className="confirmation">
          <h3>Perfil de {name}</h3>
          <dl>
            <dt>Vivienda</dt>
            <dd>{selected.vivienda ?? 'Sin responder'}</dd>
            <dt>Horas fuera</dt>
            <dd>{selected.horasFuera ?? 'Sin responder'}</dd>
            <dt>Presupuesto mensual (S/)</dt>
            <dd>{selected.presupuesto ?? 'Sin responder'}</dd>
            <dt>Niños</dt>
            <dd>
              {selected.tieneNinos === null ? 'Sin responder' : selected.tieneNinos ? 'Sí' : 'No'}
            </dd>
            <dt>Otras mascotas</dt>
            <dd>
              {selected.tieneOtrasMascotas === null
                ? 'Sin responder'
                : selected.tieneOtrasMascotas
                  ? 'Sí'
                  : 'No'}
            </dd>
          </dl>
          <h4>Disponibilidad · America/Lima</h4>
          {!selected.disponibilidad?.length ? <p>Sin horarios registrados.</p> : <ul>{selected.disponibilidad.map(f => <li key={f.id}>{f.diaSemana}: {f.horaInicio}–{f.horaFin} · {f.descripcion}</li>)}</ul>}
          <h4>Solicitudes anteriores a este albergue</h4>
          {!selected.solicitudesPrevias?.length ? <p>Sin solicitudes previas.</p> : <ul>
            {selected.solicitudesPrevias.map(solicitud => <li key={solicitud.id}>
              {solicitud.mascotaNombre} · {solicitud.estado.replaceAll('_', ' ')} · {new Date(solicitud.fecha_solicitud).toLocaleDateString('es-PE')}
            </li>)}
          </ul>}
          <button className="secondary" onClick={() => setSelected(null)}>
            Cerrar perfil
          </button>
        </article>
      )}
    </section>
  );
}
