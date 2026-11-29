import { zodResolver } from '@hookform/resolvers/zod';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import ShelterFormCard from '../ShelterFormCard';
import Feedback from '../../../../components/Feedback';
import { django, json, errorMessage } from '../../../../services/http';
import type { Infrastructure } from '../../../../services/types';

const types = {
  RECEPCION: 'Recepción',
  OFICINA: 'Oficina administrativa',
  ZONA_CUARENTENA: 'Zona de cuarentena',
  ZONA_CACHORROS: 'Zona de cachorros',
  ZONA_ADULTOS: 'Zona de adultos',
  ZONA_GATOS: 'Zona de gatos',
  ENFERMERIA: 'Enfermería / Veterinaria',
  QUIROFANO: 'Quirófano',
  ALMACEN: 'Almacén de insumos',
  PATIO: 'Patio / Área de recreación',
  BAÑOS: 'Baños / Lavaderos',
  OTRO: 'Otro',
} as const;
const schema = z.object({
  tipo: z.enum(Object.keys(types) as Array<keyof typeof types>),
  nombre: z.string().trim().min(1, 'Ingresa el nombre del área.').max(100),
  descripcion: z.string(),
  capacidad: z.string().refine(value => value === '' || (Number.isSafeInteger(Number(value)) && Number(value) >= 0),
    'Ingresa un número entero mayor o igual a cero.'),
  metros_cuadrados: z.string().refine(value => value === '' || (/^(?:\d+|\d*\.\d{1,2})$/.test(value) && Number(value) <= 999999.99),
    'Ingresa una superficie de hasta 999999,99 con un máximo de dos decimales.'),
  equipamiento: z.string(),
  activo: z.boolean(),
});
type Draft = z.infer<typeof schema>;
const initial: Draft = {
  tipo: 'PATIO', nombre: '', descripcion: '', capacidad: '', metros_cuadrados: '', equipamiento: '', activo: true,
};

export default function InfraestructuraPanel({ shelterId }: { shelterId: number }) {
  const { register, reset, handleSubmit, setFocus, formState: { errors } } =
    useForm<Draft>({ resolver: zodResolver(schema), defaultValues: initial });
  const [items, setItems] = useState<Infrastructure[]>([]);
  const [id, setId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState('');
  const working = useRef(false);
  const path = `/api/albergues/${shelterId}/infraestructura/`;

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setListError('');
    try {
      const result = await django<Infrastructure[]>(path, { signal });
      if (!signal?.aborted) setItems(result);
    } catch (e) {
      if (!signal?.aborted) setListError(errorMessage(e));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function save(draft: Draft) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await django(id ? `${path}${id}/` : path, {
        method: id ? 'PATCH' : 'POST',
        body: json({
          ...draft,
          capacidad: draft.capacidad === '' ? null : Number(draft.capacidad),
          metros_cuadrados: draft.metros_cuadrados === '' ? null : draft.metros_cuadrados,
        }),
      });
      reset(initial);
      setId(null);
      setSuccess('Área guardada.');
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function remove(value: number) {
    if (working.current || !window.confirm('¿Eliminar esta área de infraestructura?')) return;
    working.current = true;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await django(`${path}${value}/`, { method: 'DELETE' });
      if (id === value) {
        setId(null);
        reset(initial);
      }
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function edit(area: Infrastructure) {
    const { id, tipo, nombre, descripcion, capacidad, metros_cuadrados, equipamiento, activo } = area;
    setId(id);
    setError('');
    setSuccess('');
    reset({
      tipo: Object.hasOwn(types, tipo) ? tipo as keyof typeof types : 'OTRO',
      nombre, descripcion, equipamiento, activo,
      capacidad: capacidad === null ? '' : String(capacidad),
      metros_cuadrados: metros_cuadrados ?? '',
    });
    requestAnimationFrame(() => setFocus('nombre'));
  }

  return (
    <section className="shelter-profile__section" id="infraestructura" aria-labelledby="shelter-areas-title">
      <h2 id="shelter-areas-title">Infraestructura</h2>
      <Feedback error={error} success={success} />
      <form className="shelter-form shelter-profile__form"
        onSubmit={event => { void handleSubmit(save)(event); }}>
        <fieldset disabled={busy}>
          <div className="shelter-form-cards shelter-profile__cards">
            <ShelterFormCard title="Datos del área" icon="building" heading="h3">
              <div className="grid">
                <label>Tipo de área
                  <select {...register('tipo')}>
                    {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label><span id="area-label-name">Nombre del área</span>
                  <input required maxLength={100} aria-invalid={!!errors.nombre}
                    aria-labelledby="area-label-name"
                    aria-describedby={errors.nombre ? 'area-error-name' : undefined} {...register('nombre')} />
                  {errors.nombre && <small id="area-error-name" className="shelter-field-error">{errors.nombre.message}</small>}
                </label>
                <label><span id="area-label-capacity">Capacidad del área</span>
                  <input type="number" min={0} step={1} aria-invalid={!!errors.capacidad}
                    aria-labelledby="area-label-capacity"
                    aria-describedby={errors.capacidad ? 'area-error-capacity' : undefined} {...register('capacidad')} />
                  {errors.capacidad && <small id="area-error-capacity" className="shelter-field-error">{errors.capacidad.message}</small>}
                </label>
                <label><span id="area-label-surface">Metros cuadrados</span>
                  <input type="number" min={0} max={999999.99} step="0.01" aria-invalid={!!errors.metros_cuadrados}
                    aria-labelledby="area-label-surface"
                    aria-describedby={errors.metros_cuadrados ? 'area-error-surface' : undefined} {...register('metros_cuadrados')} />
                  {errors.metros_cuadrados && <small id="area-error-surface" className="shelter-field-error">{errors.metros_cuadrados.message}</small>}
                </label>
              </div>
            </ShelterFormCard>
            <ShelterFormCard title="Descripción y equipamiento" icon="file" heading="h3">
              <div className="grid">
                <label>Descripción del área<textarea rows={2} {...register('descripcion')} /></label>
                <label>Equipamiento<textarea rows={2} {...register('equipamiento')} /></label>
                <label className="shelter-profile__check shelter-form__wide">
                  <input type="checkbox" {...register('activo')} /> Área activa
                </label>
              </div>
            </ShelterFormCard>
          </div>
          <div className="actions shelter-form__actions">
            <button type="submit">{id ? 'Actualizar área' : 'Agregar área'}</button>
            {id && <button type="button" className="secondary" onClick={() => {
              setId(null);
              setError('');
              reset(initial);
            }}>Cancelar edición</button>}
          </div>
        </fieldset>
      </form>

      <div className="shelter-profile__areas" aria-labelledby="shelter-area-list-title">
        <h3 id="shelter-area-list-title">Áreas registradas</h3>
        <Feedback error={listError} />
        {loading ? <p role="status">Cargando áreas…</p> : listError
          ? <button type="button" className="secondary" onClick={() => void load()}>Volver a cargar las áreas</button>
          : items.length === 0 && <p className="muted">Aún no hay áreas registradas.</p>}
        {items.length > 0 && <ul>
          {items.map(area => <li key={area.id} className="shelter-profile__area">
            <div>
              <h4>{area.nombre}</h4>
              <p>{types[area.tipo as keyof typeof types] ?? area.tipo} · {area.capacidad === null
                ? 'Capacidad sin indicar' : `Capacidad: ${area.capacidad}`}</p>
            </div>
            <span className="shelter-profile__area-state" data-active={area.activo}>{area.activo ? 'Activa' : 'Inactiva'}</span>
            <div className="actions">
              <button type="button" disabled={busy} className="secondary" onClick={() => edit(area)}>Editar área</button>
              <button type="button" disabled={busy} className="danger" onClick={() => void remove(area.id)}>Eliminar área</button>
            </div>
          </li>)}
        </ul>}
      </div>
    </section>
  );
}
