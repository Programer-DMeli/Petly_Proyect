import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useForm, useWatch, type Control } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Feedback from '../../../../components/Feedback';
import { django, json, errorMessage } from '../../../../services/http';
import { useMaxImagenMb } from '../../../../services/useMaxImagenMb';
import type { AdminPet, RegistroClinico, TipoRegistroClinico } from '../../../../services/types';
import SelectorImagen from './SelectorImagen';
import PetlyIcon from '../../../../components/PetlyIcon';
import ShelterFormCard from '../ShelterFormCard';
import { mascotasRegistradasPath } from '../shelterHomeRoute';
import '../shelter-pets.css';
import '../ficha-veterinaria.css';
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
const ejemploMascota = {
  nombre: 'Luna', especie: 'PERRO', raza: 'Mestiza', sexo: 'HEMBRA',
  tamanio: 'MEDIANO', temperamento: 'SOCIABLE', energia: 'MEDIA',
  edad_anos: '2', edad_meses: '0',
  descripcion: 'Luna es cariñosa y disfruta los paseos y los juegos. Busca una familia que le brinde tiempo y compañía.',
} satisfies Partial<MascotaFormulario>;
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
type RegistroEnEdicion = Omit<RegistroClinico, 'id'> & {
  id?: number;
  clave: string;
  modificado: boolean;
};

function SugerirDescripcion({
  control,
  busy,
  onClick,
}: {
  control: Control<MascotaFormulario>;
  busy: boolean;
  onClick: () => void;
}) {
  const nombre = useWatch({ control, name: 'nombre' });
  return (
    <button type="button" className="secondary" disabled={busy || !nombre.trim()} onClick={onClick}>
      Sugerir descripción con IA
    </button>
  );
}

function QuitarAlertaClinica({
  control,
  onClick,
}: {
  control: Control<MascotaFormulario>;
  onClick: () => void;
}) {
  const alerta = useWatch({ control, name: 'alerta_clinica' });
  return alerta ? (
    <div className="actions">
      <button type="button" className="secondary" onClick={onClick}>
        Quitar alerta clínica
      </button>
    </div>
  ) : null;
}

export default function RegistrarMascotaPage() {
  const { mascotaId } = useParams();
  return mascotaId ? <EditarMascota key={mascotaId} id={mascotaId} /> : <MascotaForm />;
}

function EditarMascota({ id }: { id: string }) {
  const [pet, setPet] = useState<AdminPet | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const validId = /^[1-9]\d*$/.test(id);

  useEffect(() => {
    if (!validId) return;
    const controller = new AbortController();
    void django<AdminPet>(`/api/mascotas/${id}/`, { signal: controller.signal })
      .then(setPet)
      .catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [attempt, id, validId]);

  if (pet) return <MascotaForm pet={pet} />;
  return (
    <section className="card">
      <h1>Editar mascota</h1>
      <Feedback error={validId ? error : 'La mascota solicitada no es válida.'} />
      {validId &&
        (error ? (
          <button
            type="button"
            onClick={() => {
              setError('');
              setAttempt(value => value + 1);
            }}
          >
            Reintentar
          </button>
        ) : (
          <p role="status">Cargando mascota…</p>
        ))}
      <Link to={mascotasRegistradasPath}>Volver a mascotas registradas</Link>
    </section>
  );
}

function MascotaForm({ pet }: { pet?: AdminPet }) {
  const id = pet?.id ?? null;
  const navigate = useNavigate();
  const { search } = useLocation();
  const page = Number(new URLSearchParams(search).get('pagina'));
  const listPath =
    Number.isSafeInteger(page) && page > 1
      ? `${mascotasRegistradasPath}?pagina=${page}`
      : mascotasRegistradasPath;
  const maxImagenMb = useMaxImagenMb();
  const {
    register,
    control,
    reset: resetFields,
    getValues,
    setValue,
    clearErrors,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: pet
      ? {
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
        }
      : initial,
    resolver: zodResolver(mascotaFormulario),
  });
  const submitting = useRef(false);
  const [registros, setRegistros] = useState<RegistroEnEdicion[]>(() =>
    (pet?.registros_clinicos ?? []).map(registro => ({
      ...registro,
      clave: `registro-${registro.id}`,
      modificado: false,
    }))
  );
  const siguienteRegistro = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [vaccinationFile, setVaccinationFile] = useState<File | null>(null);
  const [sterilizationFile, setSterilizationFile] = useState<File | null>(null);
  const evidenceCurrent = {
    vacunacion: pet?.evidencia_vacunacion ?? null,
    esterilizacion: pet?.evidencia_esterilizacion ?? null,
  };
  const [removeVaccination, setRemoveVaccination] = useState(false);
  const [removeSterilization, setRemoveSterilization] = useState(false);
  const [evidenceErrors, setEvidenceErrors] = useState<Record<string, string>>({});
  const [inputVersion, setInputVersion] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [descriptionSuggestion, setDescriptionSuggestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmarEjemplo, setConfirmarEjemplo] = useState(false);
  function aplicarEjemplo() {
    for (const key of Object.keys(ejemploMascota) as (keyof typeof ejemploMascota)[]) {
      setValue(key, ejemploMascota[key], { shouldDirty: true });
    }
    clearErrors(Object.keys(ejemploMascota) as (keyof typeof ejemploMascota)[]);
    setConfirmarEjemplo(false);
  }
  function solicitarEjemplo() {
    const valores = getValues();
    const hayDatos = (Object.keys(ejemploMascota) as (keyof typeof ejemploMascota)[])
      .some(key => valores[key] !== initial[key]);
    if (hayDatos) setConfirmarEjemplo(true);
    else aplicarEjemplo();
  }
  function reset() {
    setConfirmarEjemplo(false);
    setDescriptionSuggestion('');
    resetFields(initial);
    setRegistros([]);
    setFile(null);
    setPhotoError('');
    setVaccinationFile(null);
    setSterilizationFile(null);
    setRemoveVaccination(false);
    setRemoveSterilization(false);
    setEvidenceErrors({});
    setInputVersion(v => v + 1);
  }
  function agregarRegistro() {
    const clave = `nuevo-${siguienteRegistro.current++}`;
    setRegistros(actuales => [
      ...actuales,
      { clave, tipo: 'VACUNACION', fecha: '', modificado: true },
    ]);
  }
  function editarRegistro(clave: string, cambio: Partial<Pick<RegistroClinico, 'tipo' | 'fecha'>>) {
    setRegistros(actuales =>
      actuales.map(registro =>
        registro.clave === clave ? { ...registro, ...cambio, modificado: true } : registro
      )
    );
  }
  async function save(draft: MascotaFormulario) {
    setBusy(true);
    setError('');
    setSuccess('');
    setPhotoError('');
    try {
      if (!id && !file) throw new Error('Agrega una fotografía JPEG o PNG.');
      if (
        file &&
        (!['image/jpeg', 'image/png'].includes(file.type) || file.size > maxImagenMb * 1024 * 1024)
      )
        throw new Error(`La fotografía debe ser JPEG/PNG y no superar ${maxImagenMb} MB.`);
      const invalidEvidence: Record<string, string> = {};
      for (const [key, evidence] of [
        ['vacunacion', vaccinationFile],
        ['esterilizacion', sterilizationFile],
      ] as const) {
        if (
          evidence &&
          (!['image/jpeg', 'image/png'].includes(evidence.type) ||
            evidence.size > maxImagenMb * 1024 * 1024)
        )
          invalidEvidence[key] = `Adjunta una imagen JPEG o PNG de hasta ${maxImagenMb} MB.`;
      }
      setEvidenceErrors(invalidEvidence);
      if (Object.keys(invalidEvidence).length) {
        setError('Revisa las evidencias veterinarias indicadas.');
        return;
      }
      const form = new FormData();
      // Django convierte el multipart vacío en null, incluso al borrar una edad en edición.
      for (const [key, value] of Object.entries(draft)) form.append(key, String(value));
      const cambiosClinicos = registros
        .filter(registro => registro.modificado)
        .map(({ id: registroId, tipo, fecha }) => ({ id: registroId, tipo, fecha }));
      if (cambiosClinicos.length) form.set('registros_clinicos', json(cambiosClinicos));
      if (file) form.append('foto_principal', file);
      if (vaccinationFile) form.append('evidencia_vacunacion', vaccinationFile);
      if (sterilizationFile) form.append('evidencia_esterilizacion', sterilizationFile);
      if (removeVaccination) form.append('eliminar_evidencia_vacunacion', 'true');
      if (removeSterilization) form.append('eliminar_evidencia_esterilizacion', 'true');
      await django(id ? `/api/mascotas/${id}/` : '/api/mascotas/', {
        method: id ? 'PATCH' : 'POST',
        body: form,
      });
      if (id) {
        void navigate(listPath, { state: { mascotaGuardada: true } });
      } else {
        reset();
        setSuccess('Mascota guardada.');
      }
    } catch (e) {
      const message = errorMessage(e);
      if (/foto_principal|fotograf[ií]a/i.test(message)) setPhotoError(message);
      const nextEvidenceErrors: Record<string, string> = {};
      if (/evidencia_vacunacion|Evidencia de vacunación/i.test(message))
        nextEvidenceErrors['vacunacion'] = message;
      if (/evidencia_esterilizacion|Evidencia de esterilización/i.test(message))
        nextEvidenceErrors['esterilizacion'] = message;
      setEvidenceErrors(nextEvidenceErrors);
      setError(message);
    } finally {
      setBusy(false);
    }
  }
  async function generateDescription() {
    const draft = getValues();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await django<{ borrador: string }>(
        '/api/mascotas/generar-descripcion-borrador/',
        {
          method: 'POST',
          body: json({
            ...draft,
            edad_anos: draft.edad_anos === '' ? null : Number(draft.edad_anos),
            edad_meses: draft.edad_meses === '' ? null : Number(draft.edad_meses),
          }),
        }
      );
      setDescriptionSuggestion(result.borrador);
      setSuccess(
        'Borrador generado. Puedes editarlo, descartarlo o aplicarlo al editor antes de guardar.'
      );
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
    <section className="card shelter-pets__editor">
      <header className="shelter-pets__heading">
        <h1>{pet ? `Editar mascota: ${pet.nombre}` : 'Registrar mascota'}</h1>
        <Link className="button secondary" to={listPath}>
          <PetlyIcon name="left" /> Mascotas registradas
        </Link>
      </header>
      <Feedback error={error} success={success} />
      {import.meta.env.DEV && !pet && (
        <div className="shelter-pets__example">
          <button type="button" className="shelter-pets__example-chip" disabled={busy} onClick={solicitarEjemplo}>
            <PetlyIcon name="sparkle" /> Usar ejemplo
          </button>
          <span>Completa los datos descriptivos de prueba. Agrega una fotografía para registrar.</span>
          {confirmarEjemplo && (
            <div className="shelter-pets__example-confirm" role="group" aria-label="Confirmar datos de ejemplo">
              <p>El ejemplo reemplazará los datos descriptivos de la mascota. ¿Quieres continuar?</p>
              <div className="actions">
                <button type="button" className="secondary" onClick={() => setConfirmarEjemplo(false)}>Cancelar</button>
                <button type="button" onClick={aplicarEjemplo}>Reemplazar datos</button>
              </div>
            </div>
          )}
        </div>
      )}
      <form
        className="pet-edit-form shelter-form"
        id="registrar-mascota"
        onSubmit={e => {
          e.preventDefault();
          if (submitting.current || busy) return;
          submitting.current = true;
          void handleSubmit(save)(e)
            .catch(cause => setError(errorMessage(cause)))
            .finally(() => {
              submitting.current = false;
            });
        }}
      >
        <fieldset disabled={busy}>
          <div className="shelter-form-cards shelter-form-cards--pet">
            <ShelterFormCard heading="h2" title="Información básica" icon="clipboard">
              <label>
                Nombre de la mascota
                <input
                  required
                  maxLength={100}
                  placeholder="Ej. Bruno"
                  {...register('nombre')}
                  aria-invalid={Boolean(errors.nombre)}
                  aria-describedby={errors.nombre ? 'pet-name-error' : undefined}
                />
                {errors.nombre && (
                  <small className="shelter-field-error" id="pet-name-error">
                    {errors.nombre.message}
                  </small>
                )}
              </label>
              {selectField('especie')}
              {selectField('sexo')}
              <label>
                Raza (opcional)
                <input maxLength={100} {...register('raza')} />
              </label>
            </ShelterFormCard>
            <ShelterFormCard heading="h2" title="Características físicas" icon="ruler">
              {selectField('tamanio')}
              <div className="shelter-form-age">
                <label>
                  Edad: años
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={1}
                    aria-describedby={
                      errors.edad_anos ? 'pet-age-hint pet-years-error' : 'pet-age-hint'
                    }
                    aria-invalid={Boolean(errors.edad_anos)}
                    {...register('edad_anos')}
                  />
                  {errors.edad_anos && (
                    <small className="shelter-field-error" id="pet-years-error">
                      {errors.edad_anos.message}
                    </small>
                  )}
                </label>
                <label>
                  Edad: meses adicionales
                  <input
                    type="number"
                    min={0}
                    max={11}
                    step={1}
                    aria-describedby={
                      errors.edad_meses ? 'pet-age-hint pet-months-error' : 'pet-age-hint'
                    }
                    aria-invalid={Boolean(errors.edad_meses)}
                    {...register('edad_meses')}
                  />
                  {errors.edad_meses && (
                    <small className="shelter-field-error" id="pet-months-error">
                      {errors.edad_meses.message}
                    </small>
                  )}
                </label>
              </div>
              <p id="pet-age-hint" className="muted">
                Deja la edad vacía cuando se desconozca.
              </p>
            </ShelterFormCard>
            <ShelterFormCard heading="h2" title="Comportamiento" icon="pulse">
              {selectField('temperamento')}
              {selectField('energia')}
              <p className="muted">Si se desconocen, selecciona «Por evaluar».</p>
            </ShelterFormCard>
            <ShelterFormCard heading="h2" title="Su historia" icon="book">
              <label htmlFor="descripcion-mascota">
                Descripción de la mascota
                <textarea
                  id="descripcion-mascota"
                  rows={6}
                  placeholder="Cuenta cómo es y qué hogar necesita."
                  {...register('descripcion')}
                />
              </label>
            </ShelterFormCard>
          </div>
          <div className="pet-form-photo">
            <ShelterFormCard heading="h2" title="Fotografía y herramientas" icon="camera">
              <div className="pet-ai-tools">
                <div className="pet-ai-tools__buttons">
                  <SugerirDescripcion
                    control={control}
                    busy={busy}
                    onClick={() => void generateDescription()}
                  />
                </div>
                {descriptionSuggestion && (
                  <section className="pet-ai-result" aria-label="Borrador de descripción IA">
                    <div className="pet-ai-result__heading">
                      <span className="pet-ai-result__eyebrow">Borrador de IA</span>
                      <h4>Revisa la descripción sugerida</h4>
                      <p className="muted">
                        Puedes editarla antes de aplicarla a la descripción de la mascota.
                      </p>
                    </div>
                    <label>
                      Borrador editable de Gemini
                      <textarea
                        value={descriptionSuggestion}
                        maxLength={500}
                        onChange={e => setDescriptionSuggestion(e.target.value)}
                      />
                    </label>
                    <div className="pet-ai-result__actions">
                      <button
                        type="button"
                        onClick={() => {
                          setValue('descripcion', descriptionSuggestion, { shouldDirty: true });
                          setDescriptionSuggestion('');
                        }}
                      >
                        Aplicar descripción al editor
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setDescriptionSuggestion('')}
                      >
                        Descartar borrador
                      </button>
                    </div>
                  </section>
                )}
              </div>
              <SelectorImagen
                key={inputVersion}
                title={id ? 'Reemplazar fotografía (opcional)' : 'Fotografía principal'}
                file={file}
                maxMb={maxImagenMb}
                required={!id}
                error={photoError}
                removeLabel="Quitar fotografía seleccionada"
                onSelect={selected => {
                  setFile(selected);
                  setPhotoError('');
                }}
                onRemove={() => {
                  setFile(null);
                  setPhotoError('');
                }}
              />
            </ShelterFormCard>
          </div>
          <section className="pet-vet-card" aria-labelledby="pet-vet-title">
            <header className="pet-vet-header">
              <span className="pet-vet-header__icon">
                <PetlyIcon name="pulse" />
              </span>
              <div>
                <h2 id="pet-vet-title">Ficha veterinaria</h2>
                <p>Registra el estado de salud y los cuidados actuales.</p>
              </div>
              <span className="pet-vet-header__count">
                {registros.length
                  ? `${registros.length} ${registros.length === 1 ? 'registro' : 'registros'}`
                  : 'Sin registros'}
              </span>
            </header>
            <ShelterFormCard
              heading="h3"
              className="pet-vet-health"
              title="Salud y prevención"
              icon="check"
            >
              <label>
                Estado de salud general
                <textarea
                  maxLength={2000}
                  {...register('estado_salud_general')}
                  placeholder="Describe el estado actual de la mascota"
                />
              </label>
              <div className="pet-vet-checks">
                <label>
                  <input type="checkbox" {...register('vacunas_al_dia')} /> Vacunas al día
                </label>
                <label>
                  <input type="checkbox" {...register('esterilizado')} /> Esterilizada
                </label>
                <label>
                  <input type="checkbox" {...register('desparasitado')} /> Desparasitada
                </label>
              </div>
            </ShelterFormCard>
            <div className="pet-vet-grid">
              <ShelterFormCard
                heading="h3"
                className="pet-vet-records"
                title="Registros clínicos"
                icon="clipboard"
              >
                <p className="muted">Vacunación, esterilización y desparasitación.</p>
                {registros.length === 0 && (
                  <div className="pet-vet-empty pet-vet-empty--records">
                    <PetlyIcon name="calendar" />
                    <p>Aún no hay registros con fecha.</p>
                  </div>
                )}
                {registros.map((registro, index) => (
                  <div
                    key={registro.clave}
                    className="pet-vet-record"
                    role="group"
                    aria-label={`Registro clínico ${index + 1}`}
                  >
                    <label>
                      Tipo de procedimiento
                      <select
                        value={registro.tipo}
                        onChange={e =>
                          editarRegistro(registro.clave, {
                            tipo: e.target.value as TipoRegistroClinico,
                          })
                        }
                      >
                        {Object.entries(tiposClinicos).map(([tipo, etiqueta]) => (
                          <option key={tipo} value={tipo}>
                            {etiqueta}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Fecha del procedimiento
                      <input
                        type="date"
                        min="1000-01-01"
                        required
                        value={registro.fecha}
                        onChange={e => editarRegistro(registro.clave, { fecha: e.target.value })}
                      />
                    </label>
                    {registro.id === undefined && (
                      <div className="actions">
                        <button
                          type="button"
                          className="secondary"
                          onClick={() =>
                            setRegistros(actuales =>
                              actuales.filter(item => item.clave !== registro.clave)
                            )
                          }
                        >
                          Quitar registro nuevo
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                <div className="pet-vet-record-action">
                  <button type="button" onClick={agregarRegistro}>
                    <span aria-hidden="true">+</span>
                    Agregar registro clínico
                  </button>
                </div>
              </ShelterFormCard>
              <ShelterFormCard
                heading="h3"
                className="pet-vet-evidences"
                title="Evidencias médicas"
                icon="shield"
              >
                {(
                  [
                    [
                      'vacunacion',
                      'Evidencia de vacunación',
                      vaccinationFile,
                      setVaccinationFile,
                      removeVaccination,
                      setRemoveVaccination,
                    ],
                    [
                      'esterilizacion',
                      'Evidencia de esterilización',
                      sterilizationFile,
                      setSterilizationFile,
                      removeSterilization,
                      setRemoveSterilization,
                    ],
                  ] as const
                ).map(([key, title, selected, select, removing, setRemoving]) => (
                  <SelectorImagen
                    key={`${key}-${inputVersion}`}
                    title={title}
                    file={selected}
                    stored={evidenceCurrent[key]}
                    removing={removing}
                    maxMb={maxImagenMb}
                    removeLabel="Eliminar evidencia"
                    error={evidenceErrors[key]}
                    onSelect={evidence => {
                      select(evidence);
                      setRemoving(false);
                      setEvidenceErrors(old => ({ ...old, [key]: '' }));
                    }}
                    onRemove={() => {
                      select(null);
                      setRemoving(Boolean(evidenceCurrent[key]));
                      setEvidenceErrors(old => ({ ...old, [key]: '' }));
                    }}
                  />
                ))}
              </ShelterFormCard>
              <ShelterFormCard heading="h3" title="Cuidados especiales" icon="heart">
                <label>
                  Necesidades especiales
                  <textarea
                    rows={4}
                    maxLength={2000}
                    {...register('necesidades_especiales')}
                    placeholder="Medicación, dieta específica u otros cuidados"
                  />
                </label>
              </ShelterFormCard>
              <ShelterFormCard
                heading="h3"
                className="pet-vet-alert"
                title="Alerta clínica"
                icon="alert"
              >
                <label>
                  <span className="visually-hidden">Alerta clínica</span>
                  <textarea
                    rows={4}
                    maxLength={2000}
                    {...register('alerta_clinica')}
                    aria-describedby="alerta-clinica-ayuda"
                    placeholder="Condición médica o alergia que requiere cuidados específicos"
                  />
                </label>
                <small id="alerta-clinica-ayuda" className="muted">
                  El adoptante titular podrá verla después de la entrega. Guarda los cambios para
                  actualizarla o retirarla.
                </small>
                <QuitarAlertaClinica
                  control={control}
                  onClick={() => setValue('alerta_clinica', '', { shouldDirty: true })}
                />
              </ShelterFormCard>
            </div>
          </section>
          <div className="actions shelter-form__actions">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                if (id) void navigate(listPath);
                else reset();
              }}
            >
              {id ? 'Cancelar edición' : 'Cancelar'}
            </button>
            <button type="submit" disabled={isSubmitting}>
              {id ? 'Guardar cambios de mascota' : 'Registrar mascota'} <PetlyIcon name="forward" />
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
