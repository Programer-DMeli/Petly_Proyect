import { zodResolver } from '@hookform/resolvers/zod';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import Feedback from '../../../../components/Feedback';
import { django, errorMessage, spring } from '../../../../services/http';
import './verificacion-kyc.css';
import { identityStatus, useGuide, type GuideIdentity } from '../guia/guiaAdopcion';

interface VerificacionKyc extends GuideIdentity {
  id: number;
  dni: string;
  nombres: string;
  apellidos: string;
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
interface ApiPeruDniResult { nombres: string; apellidos: string }

const statusLabels: Record<string, string> = {
  PENDIENTE: 'Pendiente de consulta',
  VERIFICADO: 'Datos contrastados',
  PENDIENTE_REVISION: 'Pendiente de revisión',
  APROBADO_MANUAL: 'Aprobada por revisión manual',
  RECHAZADO_MANUAL: 'Rechazada por revisión manual',
};

const todayInPeru = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format();

const identitySchema = z.object({
  dni: z.string().trim().regex(/^[0-9]{8}$/, 'Ingresa los 8 dígitos del DNI.'),
  nombres: z.string().trim().min(1, 'Ingresa tus nombres.').max(100),
  apellidos: z.string().trim().min(1, 'Ingresa tus apellidos.').max(100),
  fecha_emision: z.iso.date('Ingresa una fecha de emisión válida.')
    .refine(value => value >= '0001-01-01' && value <= todayInPeru(), 'Ingresa una fecha de emisión válida hasta hoy.'),
  codigo_ubigeo: z.string().regex(/^[0-9]{6}(?:[0-9]{3})?$/, 'Ingresa los 6 o 9 dígitos del ubigeo.'),
});
type IdentityFields = z.infer<typeof identitySchema>;

const emptyIdentity: IdentityFields = { dni: '', nombres: '', apellidos: '', fecha_emision: '', codigo_ubigeo: '' };
const savedIdentity = ({ dni, nombres, apellidos, fecha_emision, codigo_ubigeo }: VerificacionKyc): IdentityFields => ({
  dni, nombres, apellidos, fecha_emision: fecha_emision ?? '', codigo_ubigeo: codigo_ubigeo ?? '',
});

function firstRecord(payload: VerificacionKyc[] | Page<VerificacionKyc>) {
  return Array.isArray(payload) ? payload[0] : payload.results[0];
}

export default function VerificacionKycPage() {
  const { updateStep } = useGuide();
  const [record, setRecord] = useState<VerificacionKyc | null>(null);
  const { control, register, reset, setValue, handleSubmit, formState: { errors, isDirty } } =
    useForm<IdentityFields>({ resolver: zodResolver(identitySchema), defaultValues: emptyIdentity });
  const dni = useWatch({ control, name: 'dni' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dniLookup, setDniLookup] = useState('');
  const [lookupFailed, setLookupFailed] = useState(false);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const lastLookupDni = useRef('');
  const saving = useRef(false);

  const load = useCallback(async (refreshProgress = false) => {
    setError('');
    setLoading(true);
    try {
      const data = await django<VerificacionKyc[] | Page<VerificacionKyc>>('/api/acceso/verificaciones-kyc/');
      const item = firstRecord(data) ?? null;
      setRecord(item);
      if (refreshProgress) updateStep('verificacion-identidad', identityStatus(item));
      if (item) {
        lastLookupDni.current = item.dni;
        reset(savedIdentity(item));
        setDniLookup('');
        setLookupFailed(false);
      }
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  }, [reset, updateStep]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const cleanDni = dni.trim();
    if (!/^[0-9]{8}$/.test(cleanDni)) {
      setDniLookup('');
      return;
    }
    if (lastLookupDni.current === cleanDni) return;

    let active = true;
    const timer = window.setTimeout(() => { void (async () => {
      setDniLookup('Buscando datos del DNI…');
      try {
        const result = await spring<ApiPeruDniResult>('/api/kyc/dni', {
          method: 'POST', body: JSON.stringify({ dni: cleanDni }),
        });
        if (!active) return;
        lastLookupDni.current = cleanDni;
        setValue('nombres', result.nombres, { shouldDirty: true, shouldValidate: true });
        setValue('apellidos', result.apellidos, { shouldDirty: true, shouldValidate: true });
        setDniLookup('');
      } catch (e) {
        if (!active) return;
        lastLookupDni.current = cleanDni;
        setDniLookup(errorMessage(e));
        setLookupFailed(true);
      }
    })(); }, 500);
    return () => { active = false; window.clearTimeout(timer); };
  }, [dni, lookupAttempt, setValue]);

  async function save(values: IdentityFields) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const saved = await django<VerificacionKyc>('/api/acceso/verificaciones-kyc/', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      lastLookupDni.current = saved.dni;
      setRecord(saved);
      updateStep('verificacion-identidad', identityStatus(saved), { celebrateSaved: true });
      reset(savedIdentity(saved));
      setSuccess('Datos guardados. Ya puedes comprobar tus nombres y DNI.');
    } catch (e) { setError(errorMessage(e)); }
    finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function consult() {
    if (!record) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      const result = await spring<ReniecResult>(`/api/kyc/verificaciones/${record.id}/consultar`, { method: 'POST' });
      const checked = { ...record, estado: result.estado, coincide: result.coincide, fecha_consulta: result.fechaConsulta, referencia_reniec: result.referencia, error_servicio: '' };
      setRecord(checked);
      updateStep('verificacion-identidad', identityStatus(checked));
      setSuccess(result.coincide ? 'Los nombres y apellidos declarados coinciden con los datos consultados en API Perú.' : 'La identidad quedó pendiente de revisión manual.');
    } catch (e) { setError(errorMessage(e)); await load(); }
    finally { setBusy(false); }
  }

  const pendingReview = record?.estado === 'PENDIENTE_REVISION';
  const incomplete = !!record && (!record.fecha_emision || !record.codigo_ubigeo);
  const disabled = busy || loading;
  const final = ['VERIFICADO', 'APROBADO_MANUAL', 'RECHAZADO_MANUAL'].includes(record?.estado ?? '');

  return <section className="identity-verification" aria-labelledby="identity-heading">
    <header className="identity-verification__intro">
      <h1 id="identity-heading">Verificación de identidad</h1>
      <p>Ingresa los datos tal como aparecen en tu DNI.</p>
      <p className="identity-verification__privacy">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
        </svg>
        Tus datos de verificación se mantienen privados.
      </p>
    </header>
    <Feedback error={error} success={success} />
    {record && <section className="identity-verification__panel" aria-labelledby="identity-status">
      <div className="identity-verification__status">
        <div aria-live="polite">
          <h2 id="identity-status">Estado de la verificación</h2>
          <span className="identity-verification__badge">{statusLabels[record.estado] ?? record.estado.replaceAll('_', ' ')}</span>
        </div>
        <button type="button" className="secondary" onClick={() => void load(true)} disabled={disabled}>Actualizar estado</button>
      </div>
      {record.fecha_consulta && <p>Consultado: {new Date(record.fecha_consulta).toLocaleString('es-PE')}</p>}
      {record.proveedor && <p>Proveedor: {record.proveedor}</p>}
      {record.referencia_reniec && <p>Referencia: {record.referencia_reniec}</p>}
      {record.error_servicio && <p role="alert">{record.error_servicio}</p>}
      {pendingReview && <p>La consulta requiere revisión administrativa. No se considera verificada hasta que se resuelva.</p>}
      {record.motivo_revision && <p>Resultado de revisión: {record.motivo_revision}</p>}
      {final && <p>La verificación está resuelta. Si necesitas corregir tus datos, comunícate con soporte.</p>}
    </section>}
    {!final && !pendingReview && <form className="identity-verification__panel" noValidate onSubmit={event => { void handleSubmit(save)(event); }}>
      <fieldset disabled={disabled}>
        <section className="identity-verification__group" aria-labelledby="identity-data">
          <h2 id="identity-data" className="identity-verification__group-heading">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <circle cx="8.5" cy="10" r="1.5" />
              <path d="M6 15a2.5 2.5 0 0 1 5 0m3-5h4m-4 4h4" />
            </svg>
            Datos del DNI
          </h2>
          <div className="identity-verification__grid">
            <div>
              <label htmlFor="identity-dni">Número de DNI</label>
              <input id="identity-dni" required inputMode="numeric" maxLength={8}
                aria-describedby={errors.dni ? 'identity-dni-help identity-dni-error' : 'identity-dni-help'}
                aria-invalid={!!errors.dni}
                {...register('dni', { onChange: (event: { target: HTMLInputElement }) => {
                  const value = event.target.value;
                  const cleaned = value.replace(/[^0-9]/g, '');
                  if (cleaned !== value) setValue('dni', cleaned, { shouldDirty: true });
                  if (cleaned === dni) return;
                  lastLookupDni.current = '';
                  setValue('nombres', '', { shouldDirty: true });
                  setValue('apellidos', '', { shouldDirty: true });
                  setValue('fecha_emision', '', { shouldDirty: true });
                  setValue('codigo_ubigeo', '', { shouldDirty: true });
                  setDniLookup('');
                  setLookupFailed(false);
                } })} />
              <p id="identity-dni-help">Al ingresar los 8 dígitos, Petly consulta tus nombres y apellidos.</p>
              {errors.dni && <p id="identity-dni-error" role="alert">{errors.dni.message}</p>}
            </div>
          </div>
          <div role="status">{dniLookup && <p className="identity-verification__badge">{dniLookup}</p>}</div>
          {lookupFailed && <button type="button" className="secondary" onClick={() => {
            lastLookupDni.current = '';
            setLookupFailed(false);
            setLookupAttempt(value => value + 1);
          }}>Reintentar consulta</button>}
          <div className="identity-verification__grid">
            <div>
              <label htmlFor="identity-names">Nombres como aparecen en el DNI</label>
              <input id="identity-names" required maxLength={100} aria-invalid={!!errors.nombres}
                aria-describedby={errors.nombres ? 'identity-names-error' : undefined} {...register('nombres')} />
              {errors.nombres && <p id="identity-names-error" role="alert">{errors.nombres.message}</p>}
            </div>
            <div>
              <label htmlFor="identity-surnames">Apellidos como aparecen en el DNI</label>
              <input id="identity-surnames" required maxLength={100} aria-invalid={!!errors.apellidos}
                aria-describedby={errors.apellidos ? 'identity-surnames-error' : undefined} {...register('apellidos')} />
              {errors.apellidos && <p id="identity-surnames-error" role="alert">{errors.apellidos.message}</p>}
            </div>
          </div>
          <div className="identity-verification__grid">
            <div>
              <label htmlFor="identity-issue-date">Fecha de emisión</label>
              <input id="identity-issue-date" type="date" required max={todayInPeru()} aria-invalid={!!errors.fecha_emision}
                aria-describedby={errors.fecha_emision ? 'identity-issue-date-error' : undefined} {...register('fecha_emision')} />
              {errors.fecha_emision && <p id="identity-issue-date-error" role="alert">{errors.fecha_emision.message}</p>}
            </div>
            <div>
              <label htmlFor="identity-ubigeo">Código de ubigeo</label>
              <input id="identity-ubigeo" required inputMode="numeric" maxLength={9} aria-invalid={!!errors.codigo_ubigeo}
                aria-describedby={errors.codigo_ubigeo ? 'identity-ubigeo-help identity-ubigeo-error' : 'identity-ubigeo-help'}
                {...register('codigo_ubigeo')} />
              <p id="identity-ubigeo-help">Ingresa los 6 o 9 dígitos del ubigeo de nacimiento que figuran en tu DNI.</p>
              {errors.codigo_ubigeo && <p id="identity-ubigeo-error" role="alert">{errors.codigo_ubigeo.message}</p>}
            </div>
          </div>
        </section>
        <div className="actions identity-verification__actions">
          <button type="submit">{record ? 'Actualizar datos' : 'Guardar datos'}</button>
          {record && <button type="button" className="secondary" onClick={() => void consult()} disabled={isDirty || incomplete}>Comprobar nombres y DNI</button>}
        </div>
        {record && (isDirty || incomplete) && <p>Guarda los datos antes de iniciar la comprobación.</p>}
      </fieldset>
    </form>}
    {!record && error && <button type="button" className="secondary" onClick={() => void load(true)} disabled={disabled}>Actualizar estado</button>}
  </section>;
}
