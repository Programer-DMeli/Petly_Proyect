import { zodResolver } from '@hookform/resolvers/zod';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { ApiError, django, errorMessage, json } from '../../../../services/http';
import type { Shelter } from '../../../../services/types';
import ShelterFormCard from '../ShelterFormCard';
import InfraestructuraPanel from './InfraestructuraPanel';

const correo = z.string().refine(value => value === '' || z.regexes.html5Email.test(value), 'Ingresa un correo válido.');
const schema = z.object({
  nombre: z.string().trim().min(1, 'Ingresa el nombre del albergue.').max(150),
  direccion: z.string().trim().min(1, 'Ingresa la dirección.').max(255),
  descripcion: z.string(),
  telefono: z.string().max(20),
  email: correo,
  capacidad_maxima: z.number('Ingresa la capacidad máxima.')
    .int('Ingresa una capacidad entera.').min(0, 'La capacidad debe ser mayor o igual a cero.'),
  responsable_nombre: z.string().max(150),
  responsable_email: correo,
  responsable_telefono: z.string().max(20),
});
type Draft = z.infer<typeof schema>;

const initial: Draft = {
  nombre: '', direccion: '', descripcion: '', telefono: '', email: '', capacidad_maxima: 0,
  responsable_nombre: '', responsable_email: '', responsable_telefono: '',
};
const fields = {
  nombre: { label: 'Nombre del albergue', type: 'text', maxLength: 150 },
  direccion: { label: 'Dirección', type: 'text', maxLength: 255 },
  telefono: { label: 'Teléfono público', type: 'tel', maxLength: 20 },
  email: { label: 'Correo de contacto público', type: 'email', maxLength: 150 },
  responsable_nombre: { label: 'Nombre del responsable', type: 'text', maxLength: 150 },
  responsable_telefono: { label: 'Teléfono del responsable', type: 'tel', maxLength: 20 },
  responsable_email: { label: 'Correo del responsable', type: 'email', maxLength: 150 },
} as const;

export default function DatosAlberguePanel() {
  const { register, reset, handleSubmit, formState: { errors } } =
    useForm<Draft>({ resolver: zodResolver(schema), defaultValues: initial });
  const [shelter, setShelter] = useState<Shelter | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError('');
    setLoading(true);
    try {
      const value = await django<Shelter>('/api/albergues/mi-perfil/', { signal });
      if (signal?.aborted) return;
      const { nombre, direccion, descripcion, telefono, email, capacidad_maxima,
        responsable_nombre, responsable_email, responsable_telefono } = value;
      reset({ nombre, direccion, descripcion, telefono, email, capacidad_maxima,
        responsable_nombre, responsable_email, responsable_telefono });
      setShelter(value);
      setLoaded(true);
    } catch (e) {
      if (signal?.aborted) return;
      if (e instanceof ApiError && e.status === 404) setLoaded(true);
      else setError(errorMessage(e));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [reset]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function save(draft: Draft) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const value = await django<Shelter>(
        shelter ? `/api/albergues/${shelter.id}/` : '/api/albergues/',
        { method: shelter ? 'PATCH' : 'POST', body: json(draft) },
      );
      setShelter(value);
      setSuccess('Información del albergue guardada.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function profileField(key: keyof typeof fields) {
    const { label, type, maxLength } = fields[key];
    const message = errors[key]?.message;
    const wide = key === 'direccion' || key.startsWith('responsable_');
    return <label key={key} className={wide ? 'shelter-form__wide' : undefined}>
      <span id={`shelter-label-${key}`}>{label}</span>
      <input id={key === 'telefono' ? 'contacto-publico' : undefined}
        type={type} maxLength={maxLength} required={key === 'nombre' || key === 'direccion'}
        aria-labelledby={`shelter-label-${key}`}
        aria-invalid={!!message} aria-describedby={message ? `shelter-error-${key}` : undefined}
        {...register(key)} />
      {message && <small className="shelter-field-error" id={`shelter-error-${key}`}>{message}</small>}
    </label>;
  }

  return <section className="shelter-profile" aria-labelledby="shelter-profile-title">
    <header className="shelter-profile__hero">
      <span className="shelter-profile__icon"><PetlyIcon name="building" /></span>
      <div>
        <h1 id="shelter-profile-title">Datos del albergue</h1>
        <p>Administra la información del albergue, su contacto y sus espacios.</p>
      </div>
    </header>

    <section className="shelter-profile__section" aria-labelledby="shelter-details-title">
      <h2 id="shelter-details-title">Información del albergue</h2>
      <Feedback error={error} success={success} />
      {loading ? <p role="status">Cargando información…</p> : !loaded
        ? <button type="button" onClick={() => void load()}>Cargar información</button>
        : <form className="shelter-form shelter-profile__form" noValidate onSubmit={event => { void handleSubmit(save)(event); }}>
          <fieldset disabled={busy}>
            <div className="shelter-form-cards shelter-profile__cards shelter-profile__cards--info">
              <ShelterFormCard title="Información pública" icon="building" heading="h3">
                <div className="grid">
                  {profileField('nombre')}
                  <label>
                    <span id="shelter-label-capacity">Capacidad máxima</span>
                    <input type="number" required min={0} step={1}
                      aria-labelledby="shelter-label-capacity"
                      aria-invalid={!!errors.capacidad_maxima}
                      aria-describedby={errors.capacidad_maxima ? 'shelter-error-capacity' : undefined}
                      {...register('capacidad_maxima', { valueAsNumber: true })} />
                    {errors.capacidad_maxima && <small className="shelter-field-error" id="shelter-error-capacity">
                      {errors.capacidad_maxima.message}
                    </small>}
                  </label>
                  {(['direccion', 'telefono', 'email'] as const).map(profileField)}
                  <label className="shelter-form__wide">Descripción<textarea rows={2} {...register('descripcion')} /></label>
                </div>
              </ShelterFormCard>
              <ShelterFormCard title="Contacto del responsable" icon="message" heading="h3">
                <div className="grid">
                  {(['responsable_nombre', 'responsable_telefono', 'responsable_email'] as const).map(profileField)}
                </div>
              </ShelterFormCard>
            </div>
            <div className="actions shelter-form__actions">
              <button type="submit">{busy ? 'Guardando…' : shelter ? 'Actualizar albergue' : 'Registrar albergue'}</button>
            </div>
          </fieldset>
        </form>}
    </section>

    {shelter && <InfraestructuraPanel key={shelter.id} shelterId={shelter.id} />}
  </section>;
}
