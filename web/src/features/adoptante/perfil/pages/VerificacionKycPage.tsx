import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Feedback from '../../../../components/Feedback';
import { django, errorMessage, spring } from '../../../../services/http';
import { useMaxImagenMb } from '../../../../services/useMaxImagenMb';
import './verificacion-kyc.css';

interface VerificacionKyc {
  id: number;
  dni: string;
  nombres: string;
  apellidos: string;
  estado: string;
  coincide: boolean | null;
  proveedor: string;
  referencia_reniec: string;
  fecha_consulta: string | null;
  ultimo_intento_en: string | null;
  error_servicio: string;
  motivo_revision: string;
  fecha_revision: string | null;
}

interface Page<T> { results: T[] }
interface ReniecResult { estado: string; coincide: boolean | null; fechaConsulta: string; referencia: string }
interface ApiPeruDniResult { dni: string; nombres: string; apellidos: string; proveedor: string }

const statusLabels: Record<string, string> = {
  PENDIENTE: 'Pendiente de consulta',
  VERIFICADO: 'Datos contrastados',
  PENDIENTE_REVISION: 'Pendiente de revisión',
  APROBADO_MANUAL: 'Aprobada por revisión manual',
  RECHAZADO_MANUAL: 'Rechazada por revisión manual',
};

function firstRecord(payload: VerificacionKyc[] | Page<VerificacionKyc>) {
  return Array.isArray(payload) ? payload[0] : payload.results[0];
}

export default function VerificacionKycPage() {
  const maxImagenMb = useMaxImagenMb();
  const [record, setRecord] = useState<VerificacionKyc | null>(null);
  const [dni, setDni] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dniLookup, setDniLookup] = useState('');
  const [lookupFailed, setLookupFailed] = useState(false);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const lastLookupDni = useRef('');
  const frontInput = useRef<HTMLInputElement>(null);
  const backInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await django<VerificacionKyc[] | Page<VerificacionKyc>>('/api/acceso/verificaciones-kyc/');
      const item = firstRecord(data) ?? null;
      setRecord(item);
      if (item) {
        lastLookupDni.current = item.dni;
        setDni(item.dni);
        setNombres(item.nombres);
        setApellidos(item.apellidos);
        setDniLookup('');
        setLookupFailed(false);
      }
    } catch (e) { setError(errorMessage(e)); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const cleanDni = dni.trim();
    if (!/^[0-9]{8}$/.test(cleanDni)) {
      setDniLookup('');
      return;
    }
    if ((lookupAttempt === 0 && record?.dni === cleanDni && nombres && apellidos) || lastLookupDni.current === cleanDni) return;

    let active = true;
    const timer = window.setTimeout(() => { void (async () => {
      setDniLookup('Buscando datos del DNI…');
      try {
        const result = await spring<ApiPeruDniResult>('/api/kyc/dni', {
          method: 'POST', body: JSON.stringify({ dni: cleanDni }),
        });
        if (!active) return;
        lastLookupDni.current = cleanDni;
        setNombres(result.nombres);
        setApellidos(result.apellidos);
        setDniLookup(`Datos completados desde ${result.proveedor}. Verifícalos antes de guardar.`);
      } catch (e) {
        if (!active) return;
        lastLookupDni.current = cleanDni;
        setDniLookup(errorMessage(e));
        setLookupFailed(true);
      }
    })(); }, 500);
    return () => { active = false; window.clearTimeout(timer); };
  }, [dni, record?.dni, nombres, apellidos, lookupAttempt]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setSuccess('');
    try {
      const body = new FormData();
      body.set('dni', dni.trim());
      body.set('nombres', nombres.trim());
      body.set('apellidos', apellidos.trim());
      if (front) body.set('documento_anverso', front);
      if (back) body.set('documento_reverso', back);
      const saved = await django<VerificacionKyc>('/api/acceso/verificaciones-kyc/', { method: 'POST', body });
      setRecord(saved);
      setFront(null);
      setBack(null);
      if (frontInput.current) frontInput.current.value = '';
      if (backInput.current) backInput.current.value = '';
      setSuccess('Documentos recibidos en almacenamiento privado. Puedes iniciar la consulta cuando estés listo.');
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  async function consult() {
    if (!record) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      const result = await spring<ReniecResult>(`/api/kyc/verificaciones/${record.id}/consultar`, { method: 'POST' });
      setRecord({ ...record, estado: result.estado, coincide: result.coincide, fecha_consulta: result.fechaConsulta, referencia_reniec: result.referencia, error_servicio: '' });
      setSuccess(result.coincide ? 'Los nombres y apellidos declarados coinciden con los datos consultados en API Perú.' : 'La identidad quedó pendiente de revisión manual.');
    } catch (e) { setError(errorMessage(e)); await load(); }
    finally { setBusy(false); }
  }

  const photos = [
    { id: 'identity-front', title: 'Frente del DNI', file: front, input: frontInput, setFile: setFront },
    { id: 'identity-back', title: 'Reverso del DNI', file: back, input: backInput, setFile: setBack },
  ].map(photo => ({
    ...photo,
    invalid: !!photo.file && (photo.file.size > maxImagenMb * 1024 * 1024 || !['image/jpeg', 'image/png'].includes(photo.file.type)),
  }));
  const fieldErrors = photos.some(photo => photo.invalid);
  const pendingReview = record?.estado === 'PENDIENTE_REVISION';
  const unsavedIdentity = !!record && (dni.trim() !== record.dni || nombres.trim() !== record.nombres || apellidos.trim() !== record.apellidos || !!front || !!back);
  const final = ['VERIFICADO', 'APROBADO_MANUAL', 'RECHAZADO_MANUAL'].includes(record?.estado ?? '');

  return <section className="identity-verification" aria-labelledby="identity-heading">
    <header className="identity-verification__intro">
      <h1 id="identity-heading">Verificación de identidad</h1>
      <p>Completa tus datos y adjunta ambos lados de tu DNI.</p>
      <p className="identity-verification__privacy">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
        </svg>
        Tus documentos se guardan en un espacio privado.
      </p>
    </header>
    <Feedback error={error} success={success} />
    {record && <section className="identity-verification__panel" aria-labelledby="identity-status">
      <div className="identity-verification__status">
        <div aria-live="polite">
          <h2 id="identity-status">Estado de la verificación</h2>
          <span className="identity-verification__badge">{statusLabels[record.estado] ?? record.estado.replaceAll('_', ' ')}</span>
        </div>
        <button type="button" className="secondary" onClick={() => void load()} disabled={busy}>Actualizar estado</button>
      </div>
      {record.fecha_consulta && <p>Consultado: {new Date(record.fecha_consulta).toLocaleString('es-PE')}</p>}
      {record.proveedor && <p>Proveedor: {record.proveedor}</p>}
      {record.referencia_reniec && <p>Referencia: {record.referencia_reniec}</p>}
      {record.error_servicio && <p role="alert">{record.error_servicio}</p>}
      {pendingReview && <p>La consulta requiere revisión administrativa. No se considera verificada hasta que se resuelva.</p>}
      {record.motivo_revision && <p>Resultado de revisión: {record.motivo_revision}</p>}
      {final && <p>La verificación está resuelta. Si necesitas corregir tus datos, comunícate con soporte.</p>}
    </section>}
    {!final && !pendingReview && <form className="identity-verification__panel" onSubmit={event => { void upload(event); }}>
      <fieldset disabled={busy}>
        <section className="identity-verification__group" aria-labelledby="identity-data">
          <h2 id="identity-data">Datos del DNI</h2>
          <label className="identity-verification__dni">Número de DNI
            <input required inputMode="numeric" pattern="[0-9]{8}" maxLength={8} aria-describedby="identity-dni-help" value={dni} onChange={e => {
              const value = e.target.value.replace(/\D/g, '').slice(0, 8);
              if (value !== dni) {
                lastLookupDni.current = '';
                setNombres('');
                setApellidos('');
                setDniLookup('');
                setLookupFailed(false);
              }
              setDni(value);
            }} />
          </label>
          <p id="identity-dni-help">Al ingresar los 8 dígitos, Petly consulta tus nombres y apellidos.</p>
          <div role="status">{dniLookup && <p className="identity-verification__badge">{dniLookup}</p>}</div>
          {lookupFailed && <button type="button" className="secondary" onClick={() => {
            lastLookupDni.current = '';
            setLookupFailed(false);
            setLookupAttempt(value => value + 1);
          }}>Reintentar consulta</button>}
          <div className="identity-verification__grid">
            <label>Nombres como aparecen en el DNI<input required maxLength={100} value={nombres} onChange={e => setNombres(e.target.value)} /></label>
            <label>Apellidos como aparecen en el DNI<input required maxLength={100} value={apellidos} onChange={e => setApellidos(e.target.value)} /></label>
          </div>
          <p>API Perú contrasta los datos declarados. La titularidad del documento requiere una verificación aparte.</p>
        </section>
        <section className="identity-verification__group" aria-labelledby="identity-photos">
          <h2 id="identity-photos">Fotos del DNI</h2>
          <p id="identity-photo-help">JPG o PNG · Máximo {maxImagenMb} MB por foto</p>
          <ul className="identity-verification__photos">
            {photos.map(({ id, title, file, input, setFile, invalid }) => (
              <li key={id} className="identity-verification__photo">
                <span className="identity-verification__photo-icon">
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <circle cx="8.5" cy="10" r="1.5" />
                    <path d="M6 15a2.5 2.5 0 0 1 5 0m3-5h4m-4 4h4" />
                  </svg>
                </span>
                <div className="identity-verification__photo-info">
                  <strong id={`${id}-title`}>{title}</strong>
                  <div id={`${id}-status`} role="status">
                    {file && <p className={invalid ? 'identity-verification__photo-error' : undefined}>
                      {invalid ? `Elige una imagen JPG o PNG de hasta ${maxImagenMb} MB.` : `Foto lista para guardar · ${file.name}`}
                    </p>}
                  </div>
                </div>
                <label className="identity-verification__photo-action">
                  <span id={`${id}-action`}>{file ? 'Cambiar foto' : 'Adjuntar foto'}</span>
                  <input
                    ref={input}
                    required
                    type="file"
                    accept="image/jpeg,image/png"
                    aria-labelledby={`${id}-action ${id}-title`}
                    aria-describedby={`identity-photo-help ${id}-status`}
                    aria-invalid={invalid || undefined}
                    onChange={e => setFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </li>
            ))}
          </ul>
        </section>
        <div className="actions identity-verification__actions"><button type="submit" disabled={busy || fieldErrors}>{record ? 'Actualizar datos y documentos' : 'Guardar documentos'}</button>
          {record && <button type="button" className="secondary" onClick={() => void consult()} disabled={busy || pendingReview || unsavedIdentity}>Comprobar nombres y DNI</button>}</div>
        {record && <p>Guarda los datos y documentos primero. La comprobación utiliza los nombres y apellidos guardados.</p>}
      </fieldset>
    </form>}
    {!record && error && <button type="button" className="secondary" onClick={() => void load()} disabled={busy}>Actualizar estado</button>}
  </section>;
}
