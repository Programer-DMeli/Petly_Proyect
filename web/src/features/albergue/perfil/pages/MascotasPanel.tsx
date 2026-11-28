import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm, useWatch, type Control } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { contactoAfiche } from '../../../../services/afichesApi';
import Feedback from '../../../../components/Feedback';
import { django, json, errorMessage, mediaUrl } from '../../../../services/http';
import { useMaxImagenMb } from '../../../../services/useMaxImagenMb';
import type { AdminPet, Page, RegistroClinico, Shelter, TipoRegistroClinico } from '../../../../services/types';
import PosterMascota from './PosterMascota';
import CertificadosVeterinarios from './CertificadosVeterinarios';
import PetlyIcon from '../../../../components/PetlyIcon';
import ShelterFormCard from '../ShelterFormCard';
import { mascotaFormulario, type MascotaFormulario } from '../mascotaFormulario';
const initial: MascotaFormulario = {
  nombre: '',
  especie: 'PERRO',
  raza: '',
  sexo: 'POR_EVAL',
  tamanio: '',
  temperamento: 'POR_EVALUAR',
  energia: 'POR_EVALUAR',
  edad_anos: '',
  edad_meses: '',
  descripcion: '',
  esterilizado: false,
  vacunas_al_dia: false,
  desparasitado: false,
  necesidades_especiales: '',
  estado_salud_general: '',
  alerta_clinica: '',
};
const choices = {
  especie: ['PERRO', 'GATO', 'OTRO'],
  sexo: ['POR_EVAL', 'HEMBRA', 'MACHO'],
  tamanio: ['', 'PEQUENO', 'MEDIANO', 'GRANDE'],
  temperamento: [
    'POR_EVALUAR',
    'TRANQUILO',
    'ACTIVO',
    'JUGUETON',
    'TIMIDO',
    'SOCIABLE',
    'INDEPENDIENTE',
  ],
  energia: ['POR_EVALUAR', 'BAJA', 'MEDIA', 'ALTA'],
};
const labels = {
  especie: 'Especie',
  sexo: 'Sexo',
  tamanio: 'Tamaño',
  temperamento: 'Temperamento',
  energia: 'Energía',
};
const tiposClinicos: Record<TipoRegistroClinico, string> = {
  VACUNACION: 'Vacunación',
  ESTERILIZACION: 'Esterilización',
  DESPARASITACION: 'Desparasitación',
};
type RegistroEnEdicion = Omit<RegistroClinico, 'id'> & { id?: number; clave: string; modificado: boolean };

function SugerirDescripcion({ control, busy, onClick }: {
  control: Control<MascotaFormulario>; busy: boolean; onClick: () => void;
}) {
  const nombre = useWatch({ control, name: 'nombre' });
  return (
    <button type="button" className="secondary" disabled={busy || !nombre.trim()} onClick={onClick}>
      Sugerir descripción con IA
    </button>
  );
}

function QuitarAlertaClinica({ control, onClick }: {
  control: Control<MascotaFormulario>; onClick: () => void;
}) {
  const alerta = useWatch({ control, name: 'alerta_clinica' });
  return alerta ? (
    <div className="actions">
      <button type="button" className="secondary" onClick={onClick}>Quitar alerta clínica</button>
    </div>
  ) : null;
}

export default function MascotasPanel({ shelter: suppliedShelter }: { shelter?: Shelter }) {
  const maxImagenMb = useMaxImagenMb();
  const [items, setItems] = useState<AdminPet[]>([]);
  const { register, control, reset: resetFields, getValues, setValue, handleSubmit,
    formState: { errors, isSubmitting } } = useForm({
    defaultValues: initial,
    resolver: zodResolver(mascotaFormulario),
  });
  const submitting = useRef(false);
  const [registros, setRegistros] = useState<RegistroEnEdicion[]>([]);
  const siguienteRegistro = useRef(0);
  const [id, setId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [fileIsImproved, setFileIsImproved] = useState(false);
  const [vaccinationFile, setVaccinationFile] = useState<File | null>(null);
  const [sterilizationFile, setSterilizationFile] = useState<File | null>(null);
  const [evidenceCurrent, setEvidenceCurrent] = useState<{ vacunacion: string | null; esterilizacion: string | null }>({ vacunacion: null, esterilizacion: null });
  const [evidencePreviews, setEvidencePreviews] = useState<Record<string, string>>({});
  const [removeVaccination, setRemoveVaccination] = useState(false);
  const [removeSterilization, setRemoveSterilization] = useState(false);
  const [evidenceErrors, setEvidenceErrors] = useState<Record<string, string>>({});
  const [improvedPhoto, setImprovedPhoto] = useState<{ dataUrl: string; base64: string; mimeType: string; name: string; originalUrl: string | null } | null>(null);
  const [inputVersion, setInputVersion] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [descriptionSuggestion, setDescriptionSuggestion] = useState('');
  const [suggestion, setSuggestion] = useState<{ etiqueta: string; explicacion: string; evidencia: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [next, setNext] = useState(false);
  const [detail, setDetail] = useState<AdminPet | null>(null);
  const [search, setSearch] = useSearchParams();
  const posterId = Number(search.get('afiche')) || null;
  const pedidoId = Number(search.get('pedido')) || null;
  const [loadedPosterPet, setLoadedPosterPet] = useState<AdminPet | null>(null);
  const posterPet = items.find(pet => pet.id === posterId)
    ?? (loadedPosterPet?.id === posterId ? loadedPosterPet : null);
  const [loadedShelter, setLoadedShelter] = useState<Shelter | null>(suppliedShelter ?? null);
  const shelter = suppliedShelter ?? loadedShelter;
  const datosAfiche = shelter && contactoAfiche(shelter);
  const contactoListo = Boolean(datosAfiche?.telefono || datosAfiche?.email);
  const load = useCallback(async () => {
    setError('');
    try {
      const result = await django<Page<AdminPet>>(`/api/mascotas/?page=${page}`);
      setItems(result.results);
      setNext(result.next !== null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [page]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (suppliedShelter) { setLoadedShelter(suppliedShelter); return; }
    void django<Shelter>('/api/albergues/mi-perfil/')
      .then(setLoadedShelter)
      .catch(e => setError(errorMessage(e)));
  }, [suppliedShelter]);
  function reset() {
    setSuggestion(null);
    setDescriptionSuggestion('');
    setId(null);
    resetFields(initial);
    setRegistros([]);
    setFile(null);
    setPhotoError('');
    setFileIsImproved(false);
    setVaccinationFile(null); setSterilizationFile(null); setEvidenceCurrent({ vacunacion: null, esterilizacion: null });
    setEvidencePreviews({});
    setRemoveVaccination(false); setRemoveSterilization(false); setEvidenceErrors({});
    setImprovedPhoto(null);
    setInputVersion(v => v + 1);
  }
  function agregarRegistro() {
    const clave = `nuevo-${siguienteRegistro.current++}`;
    setRegistros(actuales => [...actuales, { clave, tipo: 'VACUNACION', fecha: '', modificado: true }]);
  }
  function editarRegistro(clave: string, cambio: Partial<Pick<RegistroClinico, 'tipo' | 'fecha'>>) {
    setRegistros(actuales => actuales.map(registro => registro.clave === clave
      ? { ...registro, ...cambio, modificado: true }
      : registro));
  }
  async function save(draft: MascotaFormulario) {
    setBusy(true);
    setError('');
    setSuccess('');
    setPhotoError('');
    try {
      if (!id && !file) throw new Error('Agrega una fotografía JPEG o PNG.');
      if (file && (!['image/jpeg', 'image/png'].includes(file.type) || file.size > maxImagenMb * 1024 * 1024))
        throw new Error(`La fotografía debe ser JPEG/PNG y no superar ${maxImagenMb} MB.`);
      const invalidEvidence: Record<string, string> = {};
      for (const [key, evidence] of [['vacunacion', vaccinationFile], ['esterilizacion', sterilizationFile]] as const) {
        if (evidence && (!['image/jpeg', 'image/png'].includes(evidence.type) || evidence.size > maxImagenMb * 1024 * 1024))
          invalidEvidence[key] = `Adjunta una imagen JPEG o PNG de hasta ${maxImagenMb} MB.`;
      }
      setEvidenceErrors(invalidEvidence);
      if (Object.keys(invalidEvidence).length) throw new Error('Revisa las evidencias veterinarias indicadas.');
      const form = new FormData();
      // Django convierte el multipart vacío en null, incluso al borrar una edad en edición.
      for (const [key, value] of Object.entries(draft)) form.append(key, String(value));
      const cambiosClinicos = registros.filter(registro => registro.modificado)
        .map(({ id: registroId, tipo, fecha }) => ({ id: registroId, tipo, fecha }));
      if (cambiosClinicos.length) form.set('registros_clinicos', json(cambiosClinicos));
      if (file) form.append('foto_principal', file);
      if (vaccinationFile) form.append('evidencia_vacunacion', vaccinationFile);
      if (sterilizationFile) form.append('evidencia_esterilizacion', sterilizationFile);
      if (removeVaccination) form.append('eliminar_evidencia_vacunacion', 'true');
      if (removeSterilization) form.append('eliminar_evidencia_esterilizacion', 'true');
      if (fileIsImproved) form.append('foto_mejorada_confirmada', 'true');
      await django(id ? `/api/mascotas/${id}/` : '/api/mascotas/', {
        method: id ? 'PATCH' : 'POST',
        body: form,
      });
      reset();
      setSuccess('Mascota guardada.');
      await load();
    } catch (e) {
      const message = errorMessage(e);
      if (/foto_principal|fotograf[ií]a/i.test(message)) setPhotoError(message);
      const nextEvidenceErrors: Record<string, string> = {};
      if (/evidencia_vacunacion|Evidencia de vacunación/i.test(message)) nextEvidenceErrors['vacunacion'] = message;
      if (/evidencia_esterilizacion|Evidencia de esterilización/i.test(message)) nextEvidenceErrors['esterilizacion'] = message;
      setEvidenceErrors(nextEvidenceErrors);
      setError(message);
    } finally {
      setBusy(false);
    }
  }
  async function generateDescription() {
    const draft = getValues();
    setBusy(true); setError(''); setSuccess('');
    try {
      const result = await django<{ borrador: string }>('/api/mascotas/generar-descripcion-borrador/', {
        method: 'POST',
        body: json({
          ...draft,
          edad_anos: draft.edad_anos === '' ? null : Number(draft.edad_anos),
          edad_meses: draft.edad_meses === '' ? null : Number(draft.edad_meses),
        }),
      });
      setDescriptionSuggestion(result.borrador);
      setSuccess('Borrador generado. Puedes editarlo, descartarlo o aplicarlo al editor antes de guardar.');
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function suggestTemperament() {
    if (!id || file) { setError('Guarda primero el perfil y la foto actuales.'); return; }
    setBusy(true); setError(''); setSuggestion(null);
    try {
      const result = await django<{ etiqueta: string; explicacion: string; evidencia: string }>(`/api/mascotas/${id}/sugerir-temperamento/`, { method: 'POST', body: json({}) });
      setSuggestion(result);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function improvePhoto() {
    if (!id) { setError('Guarda primero la mascota y su foto para proponer una mejora.'); return; }
    if (file) { setError('Guarda primero la nueva foto; la mejora usará la foto almacenada.'); return; }
    setBusy(true); setError(''); setSuccess(''); setImprovedPhoto(null);
    try {
      const result = await django<{ original: { url: string | null }; foto_mejorada: { data_url: string; base64: string; mime_type: string; nombre: string } }>(
        `/api/mascotas/${id}/mejorar-foto/`, { method: 'POST', body: json({}) }
      );
      setImprovedPhoto({
        dataUrl: result.foto_mejorada.data_url,
        base64: result.foto_mejorada.base64,
        mimeType: result.foto_mejorada.mime_type,
        name: result.foto_mejorada.nombre,
        originalUrl: result.original.url,
      });
      setSuccess('Vista previa generada. Compara el resultado y elige si quieres usarla. La foto original sigue guardada.');
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  function selectImprovedPhoto() {
    if (!improvedPhoto) return;
    const binary = atob(improvedPhoto.base64);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    setFile(new File([bytes], improvedPhoto.name, { type: improvedPhoto.mimeType }));
    setFileIsImproved(true);
    setInputVersion(v => v + 1);
    setSuccess('Foto mejorada seleccionada. Pulsa Guardar cambios para reemplazar la original.');
  }
  async function show(value: number, edit: boolean) {
    setBusy(true);
    setError('');
    try {
      const pet = await django<AdminPet>(`/api/mascotas/${value}/`);
      if (edit) {
        setSuggestion(null);
        setDescriptionSuggestion('');
        setId(pet.id);
        setRegistros((pet.registros_clinicos ?? []).map(registro => ({
          ...registro, clave: `registro-${registro.id}`, modificado: false,
        })));
        resetFields({
          nombre: pet.nombre,
          especie: pet.especie,
          raza: pet.raza ?? '',
          sexo: pet.sexo,
          tamanio: pet.tamanio,
          temperamento: pet.temperamento,
          energia: pet.energia,
          edad_anos: pet.edad_anos === null ? '' : String(pet.edad_anos),
          edad_meses: pet.edad_meses === null ? '' : String(pet.edad_meses),
          descripcion: pet.descripcion,
          esterilizado: pet.esterilizado ?? false,
          vacunas_al_dia: pet.vacunas_al_dia ?? false,
          desparasitado: pet.desparasitado ?? false,
          necesidades_especiales: pet.necesidades_especiales ?? '',
          estado_salud_general: pet.estado_salud_general ?? '',
          alerta_clinica: pet.alerta_clinica ?? '',
        });
        setEvidenceCurrent({ vacunacion: pet.evidencia_vacunacion ?? null, esterilizacion: pet.evidencia_esterilizacion ?? null });
        setEvidencePreviews({});
        setVaccinationFile(null); setSterilizationFile(null);
        setRemoveVaccination(false); setRemoveSterilization(false); setEvidenceErrors({});
        setFile(null);
        setPhotoError('');
        setFileIsImproved(false);
        setImprovedPhoto(null);
        setInputVersion(v => v + 1);
      } else setDetail(pet);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!posterId || posterPet) return;
    const controller = new AbortController();
    void django<AdminPet>(`/api/mascotas/${posterId}/`, { signal: controller.signal })
      .then(pet => { if (!controller.signal.aborted) setLoadedPosterPet(pet); })
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)); });
    return () => controller.abort();
  }, [posterId, posterPet]);

  function mostrarAfiche(mascota: number | null, pedido?: number) {
    setSearch(actual => {
      const params = new URLSearchParams(actual);
      if (mascota) params.set('afiche', String(mascota));
      else params.delete('afiche');
      if (pedido) params.set('pedido', String(pedido));
      else params.delete('pedido');
      return params;
    }, { replace: true });
  }
  async function remove(pet: AdminPet) {
    if (!window.confirm(`¿Eliminar a ${pet.nombre}? Esta operación no se puede deshacer.`)) return;
    setBusy(true);
    setError('');
    try {
      await django(`/api/mascotas/${pet.id}/`, { method: 'DELETE' });
      if (id === pet.id) reset();
      if (items.length === 1 && page > 1) setPage(v => v - 1);
      else await load();
      setSuccess('Mascota eliminada.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function state(pet: AdminPet, estado: string) {
    if (!window.confirm(`¿Cambiar a ${pet.nombre} a ${estado.replaceAll('_', ' ')}?`)) return;
    setBusy(true);
    setError('');
    try {
      await django(`/api/mascotas/${pet.id}/cambiar-estado/`, {
        method: 'POST',
        body: json({ estado }),
      });
      await load();
      setSuccess('Disponibilidad actualizada.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function selectField(key: keyof typeof choices) {
    return (
      <label>
        {labels[key]}
        <select aria-label={labels[key]} {...register(key)}>
          {choices[key].map(value => (
            <option key={value} value={value}>
              {value === '' || value === 'POR_EVAL' || value === 'POR_EVALUAR'
                ? 'Por evaluar'
                : value.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <section className="card">
      <h2>Mascotas de mi albergue</h2>
      <Feedback error={error} success={success} />
      <form className="pet-edit-form shelter-form" id="registrar-mascota"
        onSubmit={e => {
          e.preventDefault();
          if (submitting.current || busy) return;
          submitting.current = true;
          void handleSubmit(save)(e).catch(cause => setError(errorMessage(cause))).finally(() => {
            submitting.current = false;
          });
        }}
      >
        <fieldset disabled={busy}>
          <h3>{id ? 'Editar mascota' : 'Registrar mascota'}</h3>
          <div className="shelter-form-cards shelter-form-cards--pet">
            <ShelterFormCard title="Información básica" icon="clipboard">
              <label>
                Nombre de la mascota
                <input required maxLength={100} placeholder="Ej. Bruno" {...register('nombre')}
                  aria-invalid={Boolean(errors.nombre)}
                  aria-describedby={errors.nombre ? 'pet-name-error' : undefined} />
                {errors.nombre && <small className="shelter-field-error" id="pet-name-error">{errors.nombre.message}</small>}
              </label>
              {selectField('especie')}
              {selectField('sexo')}
              <label>
                Raza (opcional)
                <input maxLength={100} {...register('raza')} />
              </label>
            </ShelterFormCard>
            <ShelterFormCard title="Características físicas" icon="ruler">
              {selectField('tamanio')}
              <div className="shelter-form-age">
                <label>
                  Edad: años
                  <input type="number" min={0} max={50} step={1} aria-describedby={errors.edad_anos ? 'pet-age-hint pet-years-error' : 'pet-age-hint'}
                    aria-invalid={Boolean(errors.edad_anos)} {...register('edad_anos')} />
                  {errors.edad_anos && <small className="shelter-field-error" id="pet-years-error">{errors.edad_anos.message}</small>}
                </label>
                <label>
                  Edad: meses adicionales
                  <input type="number" min={0} max={11} step={1} aria-describedby={errors.edad_meses ? 'pet-age-hint pet-months-error' : 'pet-age-hint'}
                    aria-invalid={Boolean(errors.edad_meses)} {...register('edad_meses')} />
                  {errors.edad_meses && <small className="shelter-field-error" id="pet-months-error">{errors.edad_meses.message}</small>}
                </label>
              </div>
              <p id="pet-age-hint" className="muted">Deja la edad vacía cuando se desconozca.</p>
            </ShelterFormCard>
            <ShelterFormCard title="Comportamiento" icon="pulse">
              {selectField('temperamento')}
              {selectField('energia')}
              <p className="muted">Si se desconocen, selecciona «Por evaluar».</p>
            </ShelterFormCard>
            <ShelterFormCard title="Su historia" icon="book">
              <label htmlFor="descripcion-mascota">
                Descripción de la mascota
                <textarea id="descripcion-mascota" rows={6} placeholder="Cuenta cómo es y qué hogar necesita."
                  {...register('descripcion')} />
              </label>
            </ShelterFormCard>
          </div>
          <div className="shelter-form-cards shelter-form-cards--pet-extra">
            <section className="pet-vet-card" aria-labelledby="pet-vet-title">
              <div><h4 id="pet-vet-title" className="shelter-form-card__title"><PetlyIcon name="pulse" /> Ficha veterinaria</h4><p className="muted">Registra el estado de salud y los cuidados actuales.</p></div>
              <label>Estado de salud general<textarea maxLength={2000} {...register('estado_salud_general')} placeholder="Describe brevemente su estado actual y observaciones relevantes" /></label>
              <div className="grid pet-vet-checks">
                <label><input type="checkbox" {...register('vacunas_al_dia')} /> Vacunas al día</label>
                <label><input type="checkbox" {...register('esterilizado')} /> Esterilizada</label>
                <label><input type="checkbox" {...register('desparasitado')} /> Desparasitada</label>
              </div>
              <section aria-labelledby="pet-clinical-history-title">
                <h5 id="pet-clinical-history-title">Historial clínico</h5>
                {registros.length === 0 && <p className="muted">Aún no hay registros con fecha.</p>}
                {registros.map((registro, index) => (
                  <div key={registro.clave} className="grid" role="group" aria-label={`Registro clínico ${index + 1}`}>
                    <label>
                      Tipo de procedimiento
                      <select value={registro.tipo} onChange={e => editarRegistro(registro.clave, { tipo: e.target.value as TipoRegistroClinico })}>
                        {Object.entries(tiposClinicos).map(([tipo, etiqueta]) => <option key={tipo} value={tipo}>{etiqueta}</option>)}
                      </select>
                    </label>
                    <label>
                      Fecha del procedimiento
                      <input type="date" min="1000-01-01" required value={registro.fecha}
                        onChange={e => editarRegistro(registro.clave, { fecha: e.target.value })} />
                    </label>
                    {registro.id === undefined && (
                      <div className="actions">
                        <button type="button" className="secondary"
                          onClick={() => setRegistros(actuales => actuales.filter(item => item.clave !== registro.clave))}>
                          Quitar registro nuevo
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                <div className="actions">
                  <button type="button" className="secondary" onClick={agregarRegistro}>Agregar registro clínico</button>
                </div>
              </section>
              {([['vacunacion', 'Evidencia de vacunación', setVaccinationFile, evidenceCurrent.vacunacion, removeVaccination, setRemoveVaccination], ['esterilizacion', 'Evidencia de esterilización', setSterilizationFile, evidenceCurrent.esterilizacion, removeSterilization, setRemoveSterilization]] as const).map(([key, title, select, stored, removing, setRemoving]) => {
                const preview = evidencePreviews[key] ?? (stored && !removing ? mediaUrl(stored) : null);
                return <div className="pet-vet-evidence" key={key}>
                  <label>{title}<input key={inputVersion} type="file" accept="image/jpeg,image/png" onChange={e => { const selectedFile = e.target.files?.[0] ?? null; select(selectedFile); setRemoving(false); setEvidenceErrors(old => ({ ...old, [key]: '' })); if (selectedFile) { const reader = new FileReader(); reader.onload = () => { if (typeof reader.result === 'string') setEvidencePreviews(old => ({ ...old, [key]: reader.result as string })); }; reader.readAsDataURL(selectedFile); } else setEvidencePreviews(old => { const next = { ...old }; delete next[key]; return next; }); }} /></label>
                  <small className="muted">JPEG o PNG, máximo {maxImagenMb} MB.</small>
                  {preview && <div className="pet-vet-preview"><img src={preview} alt={`Vista previa: ${title.toLowerCase()}`} /><button type="button" className="secondary" onClick={() => { select(null); setEvidencePreviews(old => { const next = { ...old }; delete next[key]; return next; }); if (stored) setRemoving(true); }}>Eliminar evidencia</button></div>}
                  {evidenceErrors[key] && <p className="feedback error" role="alert">{evidenceErrors[key]}</p>}
                </div>;
              })}
              <CertificadosVeterinarios key={id ?? 'nueva'} mascotaId={id} />
              <label>Necesidades especiales<textarea maxLength={2000} {...register('necesidades_especiales')} placeholder="Medicación, dieta específica u otros cuidados" /></label>
              <label>
                Alerta clínica
                <textarea maxLength={2000} {...register('alerta_clinica')} aria-describedby="alerta-clinica-ayuda"
                  placeholder="Condición médica o alergia que requiere cuidados específicos" />
              </label>
              <small id="alerta-clinica-ayuda" className="muted">
                El adoptante titular podrá verla después de la entrega. Guarda los cambios para actualizarla o retirarla.
              </small>
              <QuitarAlertaClinica control={control} onClick={() => setValue('alerta_clinica', '', { shouldDirty: true })} />
            </section>
            <ShelterFormCard title="Fotografía y herramientas" icon="camera">
              <div className="pet-ai-tools">
                <p className="muted">{id
                  ? 'La descripción IA usa los datos actuales del formulario. Para temperamento y mejora de foto se requiere la mascota y su foto guardadas.'
                  : 'Puedes sugerir la descripción con los datos del formulario antes de guardar. Temperamento y mejora de foto se habilitan después de guardar la mascota y su fotografía.'}</p>
                <div className="pet-ai-tools__buttons">
                  <SugerirDescripcion control={control} busy={busy} onClick={() => void generateDescription()} />
                  <button type="button" disabled={busy || !id || !!file} onClick={() => void suggestTemperament()}>Sugerir temperamento con Gemini</button>
                  <button type="button" className="secondary" disabled={busy || !id || !!file} onClick={() => void improvePhoto()}>
                    Proponer mejora de foto con IA
                  </button>
                </div>
                {descriptionSuggestion && <section className="pet-ai-result" aria-label="Borrador de descripción IA">
                  <div className="pet-ai-result__heading"><span className="pet-ai-result__eyebrow">Borrador de IA</span><h4>Revisa la descripción sugerida</h4><p className="muted">Puedes editarla antes de aplicarla a la descripción de la mascota.</p></div>
                  <label>Borrador editable de Gemini<textarea value={descriptionSuggestion} maxLength={500} onChange={e => setDescriptionSuggestion(e.target.value)} /></label>
                  <div className="pet-ai-result__actions"><button type="button" onClick={() => { setValue('descripcion', descriptionSuggestion, { shouldDirty: true }); setDescriptionSuggestion(''); }}>Aplicar descripción al editor</button>
                  <button type="button" className="secondary" onClick={() => setDescriptionSuggestion('')}>Descartar borrador</button></div>
                </section>}
                {suggestion && <section className="pet-ai-result" aria-label="Sugerencia de temperamento"><div className="pet-ai-result__heading"><span className="pet-ai-result__eyebrow">Sugerencia pendiente</span><h4>{suggestion.etiqueta}</h4></div><p>{suggestion.explicacion}</p><p className="muted">Observación: {suggestion.evidencia || 'Sin evidencia conductual'}</p>
                  <div className="pet-ai-result__actions">
                  <button type="button" onClick={() => { setValue('temperamento', suggestion.etiqueta, { shouldDirty: true }); setSuggestion(null); setSuccess('Etiqueta aplicada al editor. Revisa y guarda para confirmar.'); }}>Aplicar al editor</button>
                  <button type="button" className="secondary" onClick={() => setSuggestion(null)}>Descartar sugerencia</button></div></section>}
                <p className="muted pet-ai-tools__note">Las sugerencias no se guardan automáticamente. Revisa los cambios y confirma con “Guardar cambios de mascota”.</p>
              </div>
              <label>
                {id ? 'Reemplazar fotografía (opcional)' : `Fotografía JPEG/PNG, máximo ${maxImagenMb} MB`}
                <input
                  key={inputVersion}
                  type="file"
                  accept="image/jpeg,image/png"
                  required={!id}
                  aria-invalid={Boolean(photoError)}
                  aria-describedby={photoError ? 'pet-photo-error' : undefined}
                  onChange={e => { setFile(e.target.files?.[0] ?? null); setPhotoError(''); setFileIsImproved(false); setImprovedPhoto(null); }}
                />
                {photoError && <small className="shelter-field-error" id="pet-photo-error">{photoError}</small>}
              </label>
              {id && <p className="muted pet-photo-note">La mejora aparece como vista previa; la original se conserva hasta que guardes.</p>}
              {improvedPhoto && <div className="confirmation">
                <h4>Comparar fotografía</h4>
                <div className="grid">
                  {improvedPhoto.originalUrl && <figure>
                    <figcaption>Original</figcaption>
                    <img className="detail-photo" src={mediaUrl(improvedPhoto.originalUrl)} alt="Fotografía original" />
                  </figure>}
                  <figure>
                    <figcaption>Propuesta de IA</figcaption>
                    <img className="detail-photo" src={improvedPhoto.dataUrl} alt="Vista previa de fotografía mejorada" />
                  </figure>
                </div>
                <button type="button" className="secondary" onClick={selectImprovedPhoto}>Usar esta foto</button>
              </div>}
            </ShelterFormCard>
          </div>
          <div className="actions shelter-form__actions">
            <button type="button" className="secondary" onClick={reset}>
              {id ? 'Cancelar edición' : 'Cancelar'}
            </button>
            <button type="submit" disabled={isSubmitting}>
              {id ? 'Guardar cambios de mascota' : 'Registrar mascota'} <PetlyIcon name="forward" />
            </button>
          </div>
        </fieldset>
      </form>
      {items.length === 0 && <p>Aún no hay mascotas registradas.</p>}
      {items.map(p => (
        <article key={p.id} className="list-row">
          <div>
            {p.foto_principal && (
              <img className="thumbnail" src={mediaUrl(p.foto_principal)} alt={p.nombre} />
            )}
            <h3>{p.nombre}</h3>
            <span className="badge">{p.estado.replaceAll('_', ' ')}</span>
          </div>
          <div className="actions">
            <button disabled={busy} className="secondary" onClick={() => void show(p.id, false)}>
              Ver mascota
            </button>
            <button disabled={busy} className="secondary" onClick={() => void show(p.id, true)}>
              Editar mascota
            </button>
            <button disabled={busy || !p.foto_principal || !datosAfiche?.nombre || !contactoListo}
              className="secondary" onClick={() => mostrarAfiche(p.id, p.id === posterId ? pedidoId ?? undefined : undefined)}>
              Generar afiche con IA
            </button>
            {!p.foto_principal && <span className="muted">Añade una foto para generar el afiche.</span>}
            {shelter && !contactoListo && <>
              <span className="muted">Completa un teléfono o correo público del albergue.</span>
              <Link to="/albergue?seccion=datos#contacto-publico">Completar contacto público</Link>
            </>}
            <button disabled={busy} className="danger" onClick={() => void remove(p)}>
              Eliminar mascota
            </button>
            {['DISPONIBLE', 'EN_PROCESO', 'ADOPTADO']
              .filter(s => s !== p.estado)
              .map(s => (
                <button disabled={busy} key={s} onClick={() => void state(p, s)}>
                  Cambiar a {s.replaceAll('_', ' ')}
                </button>
              ))}
          </div>
        </article>
      ))}
      <div className="actions">
        <button disabled={busy || page === 1} onClick={() => setPage(v => v - 1)}>
          Página anterior
        </button>
        <span>Página {page}</span>
        <button disabled={busy || !next} onClick={() => setPage(v => v + 1)}>
          Página siguiente
        </button>
        <button disabled={busy} className="secondary" onClick={() => void load()}>
          Actualizar mascotas
        </button>
      </div>
      {detail && (
        <article className="confirmation">
          <h3>{detail.nombre}</h3>
          {detail.foto_principal && (
            <img
              className="detail-photo"
              src={mediaUrl(detail.foto_principal)}
              alt={detail.nombre}
            />
          )}
          <p>{detail.descripcion}</p>
          <p>
            {detail.especie} · {detail.tamanio} · {detail.temperamento} · {detail.energia}
          </p>
          <p>
            Edad: {detail.edad_anos ?? 'Desconocida'} años, {detail.edad_meses ?? 'Desconocidos'}{' '}
            meses
          </p>
          <p>{detail.estado}</p>
          {!!detail.registros_clinicos?.length && <>
            <h4>Historial clínico</h4>
            <ul>
              {detail.registros_clinicos.map(registro => (
                <li key={registro.id}>
                  {tiposClinicos[registro.tipo]} · <time dateTime={registro.fecha}>{registro.fecha.split('-').reverse().join('/')}</time>
                </li>
              ))}
            </ul>
          </>}
          <button onClick={() => setDetail(null)}>Cerrar detalle</button>
        </article>
      )}
      {posterPet && shelter && <PosterMascota key={posterPet.id} pet={posterPet} shelter={shelter}
        pedidoId={pedidoId} onPedido={pedido => mostrarAfiche(posterPet.id, pedido)}
        onClose={() => mostrarAfiche(null)} />}
    </section>
  );
}
