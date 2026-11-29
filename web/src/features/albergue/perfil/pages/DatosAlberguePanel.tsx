import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useController, useForm } from 'react-hook-form';
import { z } from 'zod';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage, json } from '../../../../services/http';
import type { Shelter } from '../../../../services/types';
import ShelterFormCard from '../ShelterFormCard';

const correo = z.string().refine(value => value === '' || z.regexes.html5Email.test(value), 'Ingresa un correo válido.');
const tiposFoto = ['image/jpeg', 'image/png'];
const schema = z.object({
  nombre: z.string().trim().min(1, 'Ingresa el nombre del albergue.').max(150),
  direccion: z.string().trim().min(1, 'Ingresa la dirección.').max(255),
  descripcion: z.string(),
  telefono: z.string().max(20),
  email: correo,
  sitio_web: z.string().max(200).refine(value => !value || /^https?:\/\//i.test(value) && z.url().safeParse(value).success,
    'Ingresa una dirección web que empiece por http:// o https://.'),
  horario_atencion: z.string().max(100),
  foto_perfil: z.file().min(1, 'El archivo está vacío.').max(5 * 1024 * 1024, 'La foto debe pesar como máximo 5 MB.')
    .refine(file => !file.type || tiposFoto.includes(file.type), 'Selecciona una foto JPEG o PNG.').optional(),
  capacidad_maxima: z.number('Ingresa la capacidad máxima.')
    .int('Ingresa una capacidad entera.').min(0, 'La capacidad debe ser mayor o igual a cero.'),
  responsable_nombre: z.string().max(150),
  responsable_email: correo,
  responsable_telefono: z.string().max(20),
});
type Draft = z.infer<typeof schema>;

const initial: Draft = {
  nombre: '', direccion: '', descripcion: '', telefono: '', email: '', capacidad_maxima: 0,
  responsable_nombre: '', responsable_email: '', responsable_telefono: '', sitio_web: '', horario_atencion: '',
};
const fields = {
  nombre: { label: 'Nombre del albergue', type: 'text', maxLength: 150 },
  direccion: { label: 'Dirección', type: 'text', maxLength: 255 },
  telefono: { label: 'Teléfono público', type: 'tel', maxLength: 20 },
  email: { label: 'Correo de contacto público', type: 'email', maxLength: 150 },
  sitio_web: { label: 'Sitio web', type: 'url', maxLength: 200 },
  horario_atencion: { label: 'Horario de atención', type: 'text', maxLength: 100 },
  responsable_nombre: { label: 'Nombre del responsable', type: 'text', maxLength: 150 },
  responsable_telefono: { label: 'Teléfono del responsable', type: 'tel', maxLength: 20 },
  responsable_email: { label: 'Correo del responsable', type: 'email', maxLength: 150 },
} as const;

export type VistaPerfil = {
  datos: Pick<Shelter, 'nombre' | 'descripcion' | 'direccion' | 'telefono' | 'email' | 'sitio_web' | 'horario_atencion'>;
  foto?: string;
};

export default function DatosAlberguePanel({ shelter, onSave, onPreview, ref }: {
  shelter: Shelter | null;
  onSave: (shelter: Shelter) => void;
  onPreview: (vista: VistaPerfil) => void;
  ref: Ref<{ preview: () => Promise<void> }>;
}) {
  const { register, reset, handleSubmit, getValues, setValue, trigger, control, formState: { errors } } =
    useForm<Draft>({ resolver: zodResolver(schema), defaultValues: initial });
  const { field: campoFoto } = useController({ control, name: 'foto_perfil' });
  const foto = campoFoto.value;
  const [fotoLocal, setFotoLocal] = useState<string>();
  const inputFoto = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    if (!shelter) return;
    const { nombre, direccion, descripcion, telefono, email, capacidad_maxima,
      responsable_nombre, responsable_email, responsable_telefono, sitio_web, horario_atencion } = shelter;
    reset({ nombre, direccion, descripcion, telefono, email, capacidad_maxima,
      responsable_nombre, responsable_email, responsable_telefono, sitio_web, horario_atencion });
    if (inputFoto.current) inputFoto.current.value = '';
  }, [shelter, reset]);

  useEffect(() => {
    if (!foto || !schema.shape.foto_perfil.safeParse(foto).success) {
      setFotoLocal(undefined);
      return;
    }
    const url = URL.createObjectURL(foto);
    setFotoLocal(url);
    return () => URL.revokeObjectURL(url);
  }, [foto]);

  useImperativeHandle(ref, () => ({
    async preview() {
      if (saving.current) return;
      if (!await trigger('foto_perfil')) {
        inputFoto.current?.focus();
        return;
      }
      const { nombre, descripcion, direccion, telefono, email, sitio_web, horario_atencion } = getValues();
      onPreview({ datos: { nombre: nombre.trim(), descripcion, direccion, telefono, email, sitio_web, horario_atencion }, foto: fotoLocal });
    },
  }), [trigger, getValues, onPreview, fotoLocal]);

  async function save({ foto_perfil, ...draft }: Draft) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      let body: FormData | string = json(draft);
      if (foto_perfil) {
        const datos = new FormData();
        Object.entries(draft).forEach(([key, value]) => datos.append(key, String(value)));
        datos.append('foto_perfil', foto_perfil);
        body = datos;
      }
      const value = await django<Shelter>(
        shelter ? `/api/albergues/${shelter.id}/` : '/api/albergues/',
        { method: shelter ? 'PATCH' : 'POST', body },
      );
      onSave(value);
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
    const wide = key === 'direccion' || key === 'sitio_web' || key.startsWith('responsable_');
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

  return <section className="shelter-profile__section shelter-profile__editor" aria-labelledby="editar-perfil">
      <h2 id="editar-perfil" tabIndex={-1}><PetlyIcon name="building" /> Editar perfil</h2>
      <form className="shelter-form shelter-profile__form" noValidate onSubmit={event => { void handleSubmit(save)(event); }}>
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
                  {(['direccion', 'telefono', 'email', 'horario_atencion', 'sitio_web'] as const).map(profileField)}
                  <label className="shelter-form__wide">Descripción<textarea rows={2} {...register('descripcion')} /></label>
                </div>
              </ShelterFormCard>
              <div className="shelter-profile__form-side">
              <ShelterFormCard title="Foto del albergue" icon="camera" heading="h3">
                <label htmlFor="shelter-profile-photo-input">Subir foto del albergue</label>
                <input id="shelter-profile-photo-input" ref={elemento => {
                  inputFoto.current = elemento;
                  campoFoto.ref(elemento);
                }} type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                  aria-invalid={!!errors.foto_perfil}
                  aria-describedby={errors.foto_perfil ? 'shelter-photo-help shelter-photo-error' : 'shelter-photo-help'}
                  onChange={event => setValue('foto_perfil', event.currentTarget.files?.[0], { shouldValidate: true })} />
                <small id="shelter-photo-help">JPG o PNG. Máximo 5 MB.</small>
                {errors.foto_perfil && <small id="shelter-photo-error" className="shelter-field-error" role="alert">
                  {errors.foto_perfil.message}
                </small>}
                {fotoLocal && <img key={fotoLocal} className="shelter-profile__photo-draft" src={fotoLocal} alt="Foto seleccionada" />}
                {foto && <button type="button" className="secondary shelter-profile__clear-photo" onClick={() => {
                  setValue('foto_perfil', undefined, { shouldValidate: true });
                  if (inputFoto.current) {
                    inputFoto.current.value = '';
                    inputFoto.current.focus();
                  }
                }}>Descartar foto seleccionada</button>}
              </ShelterFormCard>
              <ShelterFormCard title="Contacto del responsable" icon="lock" heading="h3">
                <p className="shelter-profile__private-note">Datos de gestión interna.</p>
                <div className="grid">
                  {(['responsable_nombre', 'responsable_telefono', 'responsable_email'] as const).map(profileField)}
                </div>
              </ShelterFormCard>
              </div>
            </div>
            <Feedback error={error} success={success} />
            <p className="shelter-profile__publish-note">Al guardar, se actualizan los datos públicos que ven los adoptantes.</p>
            <div className="actions shelter-form__actions">
              <button type="submit">{busy ? 'Guardando…' : 'Guardar perfil'}</button>
            </div>
          </fieldset>
      </form>
  </section>;
}
