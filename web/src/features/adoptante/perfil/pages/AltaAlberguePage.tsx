import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage, fetchDjangoFile } from '../../../../services/http';
import { roleHome } from '../../../../services/session';
import {
  camposInstitucion, institucionVacia, limiteCampoInstitucion, tipoCampoInstitucion,
} from '../../../albergue/perfil/datosInstitucion';
import SelectorImagen from '../../../albergue/perfil/pages/SelectorImagen';
import { etiquetasAlta, rutaAltaAlbergue, rutaFotoAlta, type SolicitudAlta } from '../../../albergue/perfil/altaAlbergue';
import GuideMascot from '../guia/GuideMascot';
import '../../../albergue/perfil/ficha-veterinaria.css';
import './alta-albergue.css';

const endpoint = '/api/albergues/mi-solicitud-alta/';
const limiteFoto = 5;
const texto = (campo: keyof typeof camposInstitucion) => z.string().max(limiteCampoInstitucion(campo));
const correo = (campo: 'email' | 'responsable_email') =>
  texto(campo).refine(valor => !valor || z.regexes.html5Email.test(valor), 'Ingresa un correo válido.');
const esquema = z.object({
  nombre: texto('nombre').trim().min(1, 'Ingresa el nombre del albergue.'),
  direccion: texto('direccion').trim().min(1, 'Ingresa la dirección del albergue.'),
  telefono: texto('telefono'),
  email: correo('email'),
  sitio_web: texto('sitio_web').refine(valor => !valor || z.url().safeParse(valor).success, 'Ingresa una URL válida.'),
  horario_atencion: texto('horario_atencion'),
  responsable_nombre: texto('responsable_nombre'),
  responsable_email: correo('responsable_email'),
  responsable_telefono: texto('responsable_telefono'),
  capacidad_maxima: z.number('Ingresa la capacidad máxima.').int().min(0),
  descripcion: z.string(),
  foto_perfil: z.file().min(1, 'El archivo está vacío.')
    .max(limiteFoto * 1024 * 1024, 'La foto debe pesar como máximo 5 MB.')
    .refine(foto => !foto.type || ['image/jpeg', 'image/png'].includes(foto.type), 'Selecciona una foto JPEG o PNG.')
    .nullable(),
});
type DatosAlta = z.infer<typeof esquema>;
const camposAlbergue = ['nombre', 'direccion', 'telefono', 'email', 'sitio_web', 'horario_atencion'] as const;
const camposResponsable = ['responsable_nombre', 'responsable_email', 'responsable_telefono'] as const;
const rutaSeguimiento = `${rutaAltaAlbergue}?vista=seguimiento`;
const rutaEdicion = `${rutaAltaAlbergue}?vista=editar`;

export default function AltaAlberguePage() {
  const [solicitud, setSolicitud] = useState<SolicitudAlta | null>();
  const [error, setError] = useState('');
  const [consultando, setConsultando] = useState(true);
  const [intento, setIntento] = useState(0);
  const [fotoGuardada, setFotoGuardada] = useState('');
  const [enviada, setEnviada] = useState(false);
  const [cambiosGuardados, setCambiosGuardados] = useState(false);
  const [busqueda] = useSearchParams();
  const seguimiento = busqueda.get('vista') === 'seguimiento';
  const editar = busqueda.get('vista') === 'editar';
  const navegar = useNavigate();
  const enviando = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const { control, register, reset, handleSubmit, formState: { errors, isSubmitting } } = useForm<DatosAlta>({
    resolver: zodResolver(esquema),
    defaultValues: { ...institucionVacia, foto_perfil: null },
    mode: 'onChange',
  });
  const { field: foto, fieldState: estadoFoto } = useController({ name: 'foto_perfil', control });
  const editable = solicitud?.estado === 'PENDIENTE' || solicitud?.estado === 'RECHAZADA';
  const editando = editar && editable;
  const fotoExistente = solicitud?.tiene_foto && (editando || solicitud.estado === 'RECHAZADA') ? solicitud.id : null;

  useEffect(() => {
    const controller = new AbortController();
    setConsultando(true);
    void django<{ solicitud: SolicitudAlta | null }>(endpoint, { signal: controller.signal }).then(respuesta => {
      if (controller.signal.aborted) return;
      setSolicitud(respuesta.solicitud);
      reset({ ...institucionVacia, ...respuesta.solicitud?.datos, foto_perfil: null });
    }).catch(causa => {
      if (!controller.signal.aborted) setError(errorMessage(causa));
    }).finally(() => {
      if (!controller.signal.aborted) setConsultando(false);
    });
    return () => controller.abort();
  }, [intento, reset]);

  const celebrar = enviada && solicitud?.estado === 'PENDIENTE' && !seguimiento && !editar;
  useEffect(() => {
    if (celebrar || seguimiento || editando) titulo.current?.focus();
  }, [celebrar, seguimiento, editando]);

  useEffect(() => {
    setFotoGuardada('');
    if (fotoExistente === null) return;
    const controller = new AbortController();
    let url: string | undefined;
    void fetchDjangoFile(rutaFotoAlta(fotoExistente), { signal: controller.signal })
      .then(respuesta => respuesta.blob()).then(imagen => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(imagen);
        setFotoGuardada(url);
      }).catch(() => {
        if (!controller.signal.aborted) setFotoGuardada('');
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [fotoExistente, solicitud?.actualizado_en]);

  async function enviar({ foto_perfil, ...datos }: DatosAlta) {
    if (enviando.current) return;
    enviando.current = true;
    setError('');
    try {
      const body = new FormData();
      for (const [campo, valor] of Object.entries(datos)) body.append(campo, String(valor));
      if (foto_perfil) body.append('foto_perfil', foto_perfil);
      if (solicitud?.datos.foto_url) body.append('foto_url', solicitud.datos.foto_url);
      if (editando && solicitud) body.append('actualizado_en', solicitud.actualizado_en);
      const guardada = await django<SolicitudAlta>(endpoint, { method: editando ? 'PUT' : 'POST', body });
      setSolicitud(guardada);
      reset({ ...institucionVacia, ...guardada.datos, foto_perfil: null });
      if (editando) {
        setEnviada(false);
        setCambiosGuardados(true);
        await navegar(rutaSeguimiento, { replace: true });
      } else {
        setEnviada(true);
      }
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      enviando.current = false;
    }
  }

  function actualizar() {
    setError('');
    setCambiosGuardados(false);
    setIntento(actual => actual + 1);
  }

  function campos(nombres: readonly (typeof camposAlbergue[number] | typeof camposResponsable[number])[]) {
    return nombres.map(campo => (
      <label key={campo} className={campo === 'direccion' ? 'alta-albergue__direccion' : undefined}>
        {camposInstitucion[campo]}
        <input type={tipoCampoInstitucion(campo)} maxLength={limiteCampoInstitucion(campo)}
          required={campo === 'nombre' || campo === 'direccion'}
          aria-invalid={!!errors[campo]} aria-describedby={errors[campo] ? `alta-error-${campo}` : undefined}
          {...register(campo)} />
        {errors[campo] && <small id={`alta-error-${campo}`} role="alert">{errors[campo].message}</small>}
      </label>
    ));
  }

  if (celebrar) {
    return (
      <section className="card alta-albergue alta-albergue__celebracion" aria-labelledby="alta-albergue-titulo">
        <div className="alta-albergue__felicitacion">
          <div className="alta-albergue__mascota">
            <PetlyIcon name="sparkle" />
            <GuideMascot jumping />
          </div>
          <div>
            <h1 id="alta-albergue-titulo" ref={titulo} tabIndex={-1}>¡Felicitaciones! Tu solicitud fue enviada</h1>
            <p>Gracias por dar el primer paso para que más mascotas encuentren un hogar. Nuestro equipo revisará la solicitud de <strong>{solicitud.datos.nombre}</strong>.</p>
          </div>
          <Link className="button alta-albergue__seguimiento" to={rutaSeguimiento} onClick={actualizar}>
            <PetlyIcon name="clipboard" /> Ver seguimiento de cuenta de albergue <PetlyIcon name="forward" />
          </Link>
        </div>
        <img className="alta-albergue__portada" src="/images/carruseles/imagen_1.png" alt="Un cachorro en brazos" />
      </section>
    );
  }

  const muestraSeguimiento = !editando && (seguimiento || solicitud?.estado === 'PENDIENTE' || solicitud?.estado === 'APROBADA');
  if (muestraSeguimiento && solicitud) {
    return (
      <section className="card alta-albergue alta-albergue__panel-estado" aria-labelledby="alta-albergue-titulo">
        <div className="alta-albergue__estado">
          <h1 id="alta-albergue-titulo" ref={titulo} tabIndex={-1}>Seguimiento de cuenta de albergue</h1>
          <div className="alta-albergue__resumen">
            <p className="alta-albergue__estado-etiqueta" role="status" data-estado={solicitud.estado}>
              <PetlyIcon name={solicitud.estado === 'APROBADA' ? 'check' : 'clipboard'} /> {etiquetasAlta[solicitud.estado]}
            </p>
            <h2>{solicitud.datos.nombre}</h2>
            {solicitud.estado === 'PENDIENTE' && <p>El equipo de Petly está revisando tu solicitud. Puedes actualizar los datos del albergue mientras está pendiente.</p>}
            {solicitud.estado === 'RECHAZADA' && <p><strong>Motivo del rechazo</strong><br />{solicitud.motivo}</p>}
            {solicitud.estado === 'APROBADA' && <p>Vuelve a iniciar sesión para abrir el panel de tu albergue.</p>}
          </div>
          <Feedback error={error} success={cambiosGuardados ? 'Guardamos los cambios de tu solicitud.' : ''} />
          <div className="alta-albergue__acciones">
            {editable && <Link className="button alta-albergue__seguimiento" to={rutaEdicion} aria-disabled={consultando} onClick={event => {
              if (consultando) {
                event.preventDefault();
                return;
              }
              setEnviada(false);
              setCambiosGuardados(false);
              setError('');
            }}>
              <PetlyIcon name="clipboard" /> Editar solicitud de creación de albergue
            </Link>}
            <button type="button" className="secondary alta-albergue__seguimiento" disabled={consultando} onClick={actualizar}>
              <PetlyIcon name="refresh" /> {consultando ? 'Consultando estado…' : 'Actualizar estado'}
            </button>
            <Link className="button secondary alta-albergue__seguimiento" to={roleHome('ADOPTANTE')}>
              <PetlyIcon name="home" /> Volver a Inicio
            </Link>
          </div>
        </div>
        <img className="alta-albergue__portada" src="/images/carruseles/imagen_3.png" alt="Un niño abraza a su perro en el jardín" />
      </section>
    );
  }

  return (
    <section className="card alta-albergue" aria-labelledby="alta-albergue-titulo">
      <h1 id="alta-albergue-titulo" ref={titulo} tabIndex={-1}>
        {editando ? 'Editar solicitud de creación de albergue' : muestraSeguimiento ? 'Seguimiento de cuenta de albergue' : 'Registrar un albergue'}
      </h1>
      {editando ? <p>Actualiza los datos de tu institución para que administración revise la versión más reciente.</p>
        : !muestraSeguimiento && <p>Completa la información de tu institución. El panel del albergue estará disponible cuando se apruebe la solicitud.</p>}
      <Feedback error={error} />
      {solicitud === undefined && (error ? (
        <button type="button" className="secondary" onClick={() => { setError(''); setIntento(actual => actual + 1); }}>
          Reintentar
        </button>
      ) : <p role="status">Consultando tu solicitud…</p>)}
      {solicitud?.estado === 'RECHAZADA' && (
        <div className="alta-albergue__resumen">
          <p role="status"><strong>{etiquetasAlta[solicitud.estado]}</strong></p>
          <p>Motivo del rechazo: {solicitud.motivo}</p>
        </div>
      )}
      {seguimiento && solicitud === null && (
        <div>
          <p>Aún no has enviado una solicitud.</p>
          <Link className="button" to={rutaAltaAlbergue}>Registrar un albergue</Link>
        </div>
      )}
      {!seguimiento && (editando || solicitud === null || solicitud?.estado === 'RECHAZADA') && (
        <form onSubmit={event => void handleSubmit(enviar)(event)}>
          <fieldset disabled={isSubmitting}>
            <legend><PetlyIcon name="building" /> Información institucional</legend>
            <div className="alta-albergue__campos">
              {campos(camposAlbergue)}
              <label>
                Capacidad máxima
                <input type="number" min={0} step={1} required aria-invalid={!!errors.capacidad_maxima}
                  aria-describedby={errors.capacidad_maxima ? 'alta-error-capacidad' : undefined}
                  {...register('capacidad_maxima', { valueAsNumber: true })} />
                {errors.capacidad_maxima && <small id="alta-error-capacidad" role="alert">{errors.capacidad_maxima.message}</small>}
              </label>
              <label className="alta-albergue__fila">
                Descripción institucional
                <textarea {...register('descripcion')} />
              </label>
            </div>
          </fieldset>
          <fieldset disabled={isSubmitting}>
            <legend><PetlyIcon name="user" /> Responsable del albergue</legend>
            <div className="alta-albergue__campos alta-albergue__campos--responsable">
              {campos(camposResponsable)}
            </div>
          </fieldset>
          <fieldset disabled={isSubmitting}>
            <legend><PetlyIcon name="upload" /> Fotografía</legend>
            <SelectorImagen title="Subir foto del Albergue" file={foto.value} maxMb={limiteFoto}
              removeLabel="Quitar selección" error={estadoFoto.error?.message}
              inputRef={foto.ref} onSelect={foto.onChange} onRemove={() => foto.onChange(null)} />
            {fotoExistente !== null && !foto.value && (
              <div className="pet-vet-preview">
                {fotoGuardada && <img src={fotoGuardada} alt="Foto actual de la solicitud" />}
                <small>Conservarás la foto actual si no seleccionas otra.</small>
              </div>
            )}
          </fieldset>
          <div className="alta-albergue__acciones">
            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando…' : editando ? 'Guardar cambios' : 'Enviar solicitud'}
            </button>
            {editando && <button type="button" className="secondary" disabled={isSubmitting} onClick={() => {
              reset({ ...institucionVacia, ...solicitud.datos, foto_perfil: null });
              actualizar();
              void navegar(rutaSeguimiento, { replace: true });
            }}>Cancelar edición</button>}
          </div>
        </form>
      )}
    </section>
  );
}
