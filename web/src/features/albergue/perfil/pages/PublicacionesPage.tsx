import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import {
  cargarFondo,
  consultarPublicacion,
  crearPublicacion,
  guardarTextoPublicacion,
  listarPublicaciones,
  programarPublicacion,
  regenerarPublicacion,
  type Publicacion,
} from '../../../../services/afichesApi';
import { downloadDjango, errorMessage } from '../../../../services/http';
import { guardarImagenGaleria } from '../../../../services/galeriaApi';
import type { Page } from '../../../../services/types';
import ShelterFormCard from '../ShelterFormCard';
import MarketingPublicaciones from './MarketingPublicaciones';
import { campoHorario, horaLima, limaLocal } from './publicacionesHorario';
import './publicaciones.css';

const estado = {
  PENDIENTE: 'En cola',
  RESERVADO: 'Generando',
  COMPLETADO: 'Listo',
  FALLIDO: 'Fallido',
};
const errores: Record<string, string> = {
  SESION: 'La sesión de Codex necesita renovarse.',
  CUPO: 'Codex agotó el cupo de generación.',
  PLAZO: 'La generación superó el tiempo disponible.',
  FOTO: 'La foto registrada ya no está disponible o cambió.',
  PNG_INVALIDO: 'El generador entregó una imagen inválida.',
  TEXTO_NO_CONFIGURADO: 'Gemini requiere configuración en Petly.',
  TEXTO_NO_DISPONIBLE: 'Gemini no respondió correctamente.',
  TEXTO_INVALIDO: 'Gemini entregó un borrador inválido.',
  RESERVA_VENCIDA: 'El trabajador interrumpió la generación.',
  COMPOSICION: 'No se pudo componer la imagen.',
  DATOS_ACTUALIZADOS: 'Los datos del evento cambiaron mientras se preparaba el afiche.',
};
const fecha = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});
const esquema = z.object({
  texto_redes: z.string().trim().min(1, 'Escribe el texto del post.').max(1000),
});

function HorarioPublicacion({
  valor,
  obligatorio,
  guardar,
}: {
  valor?: string | null;
  obligatorio?: boolean;
  guardar: (horario: string | null) => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const enviando = useRef(false);
  const ayudaId = useId();
  const errorId = useId();
  const resolver = zodResolver(z.object({ horario: campoHorario }));
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver,
    defaultValues: {
      horario: valor ? limaLocal(valor) : '',
    },
  });
  const enviar = handleSubmit(async ({ horario }) => {
    if (enviando.current) return;
    enviando.current = true;
    setError('');
    setExito('');
    try {
      await guardar(horario ? horaLima(horario) : null);
      setExito(
        horario
          ? 'Horario guardado.'
          : 'El post se preparará en cuanto haya un trabajador disponible.'
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      enviando.current = false;
    }
  });
  return (
    <form className="publicaciones__horario" onSubmit={event => void enviar(event)}>
      <label>
        ¿Cuándo lo necesitas listo?
        <input
          type="datetime-local"
          required={obligatorio}
          {...register('horario')}
          aria-invalid={Boolean(errors.horario)}
          aria-describedby={errors.horario ? `${ayudaId} ${errorId}` : ayudaId}
        />
      </label>
      <small id={ayudaId}>Hora de Lima. Petly empezará antes de la hora indicada.</small>
      {errors.horario && (
        <p role="alert" id={errorId} className="publicaciones__error-campo">
          {errors.horario.message}
        </p>
      )}
      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Guardando…' : 'Guardar programación'}
      </button>
      <Feedback error={error} success={exito} />
    </form>
  );
}

function nombre(pedido: Publicacion) {
  return (
    pedido.texto_publicacion.titulo ||
    pedido.datos_afiche.mascota?.nombre ||
    pedido.datos_afiche.evento?.titulo ||
    pedido.datos_afiche.campana?.titulo ||
    'Publicación de adopción'
  );
}
function Etiqueta({ pedido }: { pedido: Publicacion }) {
  const pendienteTarde = pedido.atrasada && pedido.estado !== 'COMPLETADO';
  return (
    <span
      className="publicaciones__estado"
      data-estado={pendienteTarde ? 'ATRASADA' : pedido.estado}
    >
      {estado[pedido.estado]}
      {pendienteTarde && ' · Fuera de plazo'}
    </span>
  );
}

function Resultado({ pedido, acciones }: { pedido: Publicacion; acciones: ReactNode }) {
  const [imagen, setImagen] = useState('');
  const [errorVista, setErrorVista] = useState('');
  const [intentoVista, setIntentoVista] = useState(0);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const [descargando, setDescargando] = useState(false);
  const [guardandoImagen, setGuardandoImagen] = useState(false);
  const [imagenGuardada, setImagenGuardada] = useState<number | null>(null);
  const guardandoEnGaleria = useRef(false);
  const galeriaId = imagenGuardada ?? pedido.galeria_id;
  const guardandoTexto = useRef(false);
  const {
    register,
    handleSubmit,
    getValues,
    reset,
    formState: { errors: campos, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(esquema),
    defaultValues: { texto_redes: pedido.texto_publicacion.texto_redes || '' },
  });

  useEffect(() => {
    if (!pedido.png_url) return;
    setImagen('');
    setErrorVista('');
    const controller = new AbortController();
    let url = '';
    void cargarFondo(pedido.png_url, controller.signal)
      .then(blob => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setImagen(url);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setErrorVista(errorMessage(cause));
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [pedido.png_url, intentoVista]);

  const guardar = handleSubmit(async ({ texto_redes }) => {
    if (guardandoTexto.current) return;
    guardandoTexto.current = true;
    setError('');
    setExito('');
    try {
      const publicado = await guardarTextoPublicacion(pedido.id, texto_redes);
      const valor = publicado.texto_publicacion.texto_redes ?? texto_redes;
      reset({ texto_redes: valor });
      setExito('Texto guardado.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      guardandoTexto.current = false;
    }
  });

  async function copiar() {
    setError('');
    setExito('');
    try {
      await navigator.clipboard.writeText(getValues('texto_redes').trim());
      setExito('Texto copiado.');
    } catch {
      setError('No se pudo copiar automáticamente. Selecciona el texto para copiarlo.');
    }
  }

  async function descargar() {
    if (!pedido.png_url || descargando) return;
    setDescargando(true);
    setError('');
    try {
      await downloadDjango(pedido.png_url, `petly-publicacion-${pedido.id}.png`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setDescargando(false);
    }
  }

  async function guardarImagen() {
    if (guardandoEnGaleria.current || galeriaId || !pedido.png_url) return;
    guardandoEnGaleria.current = true;
    setGuardandoImagen(true);
    setError('');
    setExito('');
    try {
      const guardada = await guardarImagenGaleria(pedido.id);
      setImagenGuardada(guardada.id);
      setExito('Imagen guardada en tu galería.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      guardandoEnGaleria.current = false;
      setGuardandoImagen(false);
    }
  }

  return (
    <>
      <div className="publicaciones__resultado">
        <ShelterFormCard
          title="Vista previa del afiche"
          icon="camera"
          heading="h3"
          className="publicaciones__archivo"
        >
          <figure>
            <div className="publicaciones__marco">
              {imagen ? (
                <img
                  src={imagen}
                  alt={`Vista previa de ${nombre(pedido)}`}
                  width="1080"
                  height="1350"
                />
              ) : errorVista ? (
                <div className="publicaciones__preview">
                  <Feedback error={errorVista} />
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => setIntentoVista(valor => valor + 1)}
                  >
                    Reintentar vista previa
                  </button>
                </div>
              ) : (
                <p className="publicaciones__preview" role="status">
                  {pedido.png_url ? 'Cargando vista previa…' : 'El PNG no está disponible.'}
                </p>
              )}
            </div>
            <figcaption>PNG · 1080 × 1350</figcaption>
          </figure>
          <div className="publicaciones__acciones publicaciones__acciones-imagen">
            <button
              type="button"
              onClick={() => void descargar()}
              disabled={descargando || !pedido.png_url}
            >
              <PetlyIcon name="upload" /> {descargando ? 'Descargando…' : 'Descargar PNG'}
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() => void guardarImagen()}
              disabled={guardandoImagen || Boolean(galeriaId) || !pedido.png_url}
            >
              <PetlyIcon name={galeriaId ? 'check' : 'camera'} />
              {galeriaId ? 'Imagen guardada' : guardandoImagen ? 'Guardando…' : 'Guardar imagen'}
            </button>
          </div>
          {galeriaId && (
            <Link className="button publicaciones__galeria" to={`/albergue/galeria?imagen=${galeriaId}`}>
              <span className="publicaciones__galeria-emoji" aria-hidden="true">🖼️</span>
              <span>Ver en Mi galería</span>
              <PetlyIcon name="right" />
            </Link>
          )}
        </ShelterFormCard>
        <div className="publicaciones__editor">
          <ShelterFormCard title="Texto de la publicación" icon="file" heading="h3">
            <form onSubmit={event => void guardar(event)} className="publicaciones__texto">
              <label htmlFor="texto-publicacion">Texto para redes sociales</label>
              <textarea
                id="texto-publicacion"
                rows={6}
                maxLength={1000}
                required
                aria-invalid={Boolean(campos.texto_redes)}
                aria-describedby={
                  campos.texto_redes
                    ? 'texto-publicacion-ayuda texto-publicacion-error'
                    : 'texto-publicacion-ayuda'
                }
                {...register('texto_redes')}
              />
              <small id="texto-publicacion-ayuda">Hasta 1000 caracteres.</small>
              {campos.texto_redes && (
                <p id="texto-publicacion-error" role="alert" className="publicaciones__error-campo">
                  {campos.texto_redes.message}
                </p>
              )}
              <div className="publicaciones__acciones">
                <button type="button" className="secondary" onClick={() => void copiar()}>
                  <PetlyIcon name="clipboard" /> Copiar texto
                </button>
                <button type="submit" disabled={!isDirty || isSubmitting}>
                  {isSubmitting ? 'Guardando…' : 'Guardar texto'}
                </button>
              </div>
            </form>
          </ShelterFormCard>
          {acciones}
        </div>
      </div>
      <Feedback error={error} success={exito} />
    </>
  );
}

export default function PublicacionesPage() {
  const [search, setSearch] = useSearchParams();
  const id = Number(search.get('pedido'));
  const mascotaProgramada = Number(search.get('mascota'));
  const pagina = Math.max(1, Number(search.get('pagina')) || 1);
  const [lista, setLista] = useState<Page<Publicacion> | null>(null);
  const [pedido, setPedido] = useState<Awaited<ReturnType<typeof consultarPublicacion>> | null>(
    null
  );
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const ocupado = useRef(false);
  const panelDetalle = useRef<HTMLElement>(null);
  const enfocarPedido = useRef<number | null>(null);
  const detalle = pedido?.id === id ? pedido : null;
  const seleccionado = detalle?.publicacion ? detalle : null;
  const anterior = detalle?.publicacion === false ? detalle : null;
  const vista = search.get('vista');
  const marketing = vista === 'marketing';
  const preparados =
    vista === 'preparados' || (vista === null && seleccionado?.estado === 'COMPLETADO');
  const detalleId = detalle?.id;

  useEffect(() => {
    if (detalleId && enfocarPedido.current === detalleId) {
      enfocarPedido.current = null;
      panelDetalle.current?.focus();
    }
  }, [detalleId]);

  useEffect(() => {
    if (marketing) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    async function cargar() {
      const [listado, detalle] = await Promise.allSettled([
        listarPublicaciones(preparados, pagina, signal),
        id ? consultarPublicacion(id, signal) : Promise.resolve(null),
      ]);
      if (signal.aborted) return;
      if (listado.status === 'fulfilled') setLista(listado.value);
      if (detalle.status === 'fulfilled') setPedido(detalle.value);
      const fallo = [detalle, listado].find(item => item.status === 'rejected');
      setError(fallo ? errorMessage(fallo.reason) : '');
      if (detalle.status !== 'fulfilled' || detalle.value?.publicacion !== false) {
        timer = window.setTimeout(() => void cargar(), 4500);
      }
    }
    void cargar();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [id, preparados, pagina, marketing]);

  function abrir(nuevo: number) {
    if (nuevo === detalleId) {
      panelDetalle.current?.focus();
      return;
    }
    enfocarPedido.current = nuevo;
    const params = new URLSearchParams(search);
    params.set('pedido', String(nuevo));
    if (preparados) params.set('vista', 'preparados');
    else params.delete('vista');
    setSearch(params);
  }

  async function regenerar(actual: Publicacion) {
    if (ocupado.current) return;
    ocupado.current = true;
    setGuardando(true);
    setError('');
    try {
      const nuevo = await regenerarPublicacion(actual.id);
      setSearch({ pedido: String(nuevo.id) });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      ocupado.current = false;
      setGuardando(false);
    }
  }

  function verPagina(numero: number) {
    const params = new URLSearchParams(search);
    params.set('pagina', String(numero));
    setSearch(params);
  }

  const acciones = seleccionado && seleccionado.estado !== 'RESERVADO' && (
    <ShelterFormCard title="Preparación y programación" icon="calendar" heading="h3">
      <div className="publicaciones__gestion">
        {['COMPLETADO', 'FALLIDO'].includes(seleccionado.estado) && (
          <button
            type="button"
            className="secondary"
            disabled={guardando}
            onClick={() => void regenerar(seleccionado)}
          >
            <PetlyIcon name="sparkle" />{' '}
            {seleccionado.estado === 'FALLIDO' ? 'Reintentar' : 'Regenerar'}
          </button>
        )}
        {seleccionado.estado === 'PENDIENTE' && (
          <details className="publicaciones__programacion">
            <summary>
              <PetlyIcon name="calendar" />
              {seleccionado.necesario_para ? 'Cambiar programación' : 'Programar entrega'}
            </summary>
            <HorarioPublicacion
              key={seleccionado.id}
              valor={seleccionado.necesario_para}
              guardar={async horario => {
                setPedido(await programarPublicacion(seleccionado.id, horario));
              }}
            />
          </details>
        )}
        {['COMPLETADO', 'FALLIDO'].includes(seleccionado.estado) && (
          <details className="publicaciones__programacion">
            <summary>
              <PetlyIcon name="calendar" /> Programar nueva versión
            </summary>
            <HorarioPublicacion
              obligatorio
              guardar={async horario => {
                const nuevo = await regenerarPublicacion(seleccionado.id, horario ?? undefined);
                setSearch({ pedido: String(nuevo.id) });
              }}
            />
          </details>
        )}
      </div>
    </ShelterFormCard>
  );

  return (
    <section className="card publicaciones" aria-labelledby="publicaciones-titulo">
      <header className="publicaciones__cabecera">
        <span className="publicaciones__icono">
          <PetlyIcon name="file" />
        </span>
        <div>
          <h1 id="publicaciones-titulo">Preparar Publicaciones</h1>
          <p>Prepara el arte y el texto que vas a compartir.</p>
        </div>
      </header>
      <div role="group" aria-label="Vistas de publicaciones" className="publicaciones__filtros">
        <button
          type="button"
          aria-pressed={!marketing && !preparados}
          onClick={() => setSearch({})}
        >
          <PetlyIcon name="calendar" /> Posts por preparar
        </button>
        <button
          type="button"
          aria-pressed={preparados}
          onClick={() => setSearch({ vista: 'preparados' })}
        >
          <PetlyIcon name="check" /> Posts preparados
        </button>
        <button
          type="button"
          aria-pressed={marketing}
          onClick={() => setSearch({ vista: 'marketing' })}
        >
          <PetlyIcon name="sparkle" /> Asistente de marketing
        </button>
      </div>
      {marketing ? (
        <MarketingPublicaciones abrir={nuevo => setSearch({ pedido: String(nuevo.id) })} />
      ) : (
        <>
          <Feedback error={error} />
          <div className="publicaciones__columnas">
            <section className="publicaciones__bandeja" aria-label="Bandeja de publicaciones">
              <h2 className="publicaciones__titulo-seccion">
                <PetlyIcon name="clipboard" /> Bandeja de publicaciones
              </h2>
              {!lista ? (
                error ? (
                  <p>No se pudo cargar la bandeja.</p>
                ) : (
                  <p role="status">Cargando publicaciones…</p>
                )
              ) : lista.results.length === 0 ? (
                <p>{preparados ? 'Aún no tienes posts preparados.' : 'No hay posts pendientes.'}</p>
              ) : (
                <ul>
                  {lista.results.map(item => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={id === item.id ? 'true' : undefined}
                        onClick={() => abrir(item.id)}
                      >
                        <strong>{nombre(item)}</strong>
                        <Etiqueta pedido={item} />
                        <PetlyIcon name="right" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {(lista?.previous || lista?.next) && (
                <div className="publicaciones__acciones">
                  <button
                    type="button"
                    className="secondary"
                    disabled={!lista.previous}
                    onClick={() => verPagina(pagina - 1)}
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={!lista.next}
                    onClick={() => verPagina(pagina + 1)}
                  >
                    Siguiente
                  </button>
                </div>
              )}
              <Link className="publicaciones__enlace" to="/albergue/mascotas">
                <PetlyIcon name="paw" /> Ver mascotas registradas
              </Link>
            </section>
            <section
              ref={panelDetalle}
              tabIndex={-1}
              className="publicaciones__detalle"
              aria-label="Publicación"
            >
              {seleccionado ? (
                <>
                  <header className="publicaciones__detalle-cabecera">
                    <div>
                      <h2>{nombre(seleccionado)}</h2>
                      <p>
                        {seleccionado.completado_en ? 'Listo el ' : 'Creado el '}
                        <time dateTime={seleccionado.completado_en ?? seleccionado.creado_en}>
                          {fecha.format(
                            new Date(seleccionado.completado_en ?? seleccionado.creado_en)
                          )}
                        </time>{' '}
                        · Lima
                      </p>
                    </div>
                    <Etiqueta pedido={seleccionado} />
                  </header>
                  {seleccionado.desactualizada && (
                    <p className="publicaciones__aviso" role="status">
                      <PetlyIcon name="alert" />
                      El afiche necesita actualizarse para reflejar los datos del evento.
                    </p>
                  )}
                  {seleccionado.necesario_para && (
                    <p className="publicaciones__hora">
                      <PetlyIcon name="calendar" />
                      {seleccionado.atrasada ? <strong>Fuera de plazo · </strong> : null}
                      Necesario para{' '}
                      <time dateTime={seleccionado.necesario_para}>
                        {fecha.format(new Date(seleccionado.necesario_para))}
                      </time>{' '}
                      en Lima.
                    </p>
                  )}
                  {seleccionado.generar_desde && seleccionado.estado === 'PENDIENTE' && (
                    <p className="publicaciones__hora">
                      Inicio previsto {fecha.format(new Date(seleccionado.generar_desde))}.
                    </p>
                  )}
                  {seleccionado.intentos > 1 && (
                    <p className="publicaciones__hora">
                      Intentos del trabajador · {seleccionado.intentos}
                    </p>
                  )}
                  {seleccionado.estado === 'COMPLETADO' ? (
                    <Resultado key={seleccionado.id} pedido={seleccionado} acciones={acciones} />
                  ) : (
                    <>
                      <p className="publicaciones__estado-encargo" role="status">
                        <PetlyIcon
                          name={seleccionado.estado === 'FALLIDO' ? 'alert' : 'calendar'}
                        />
                        {seleccionado.estado === 'FALLIDO'
                          ? (errores[seleccionado.error_codigo] ??
                            'No se pudo preparar la publicación.')
                          : 'El trabajador seguirá preparando tu publicación aunque cierres este panel.'}
                      </p>
                      {acciones}
                    </>
                  )}
                </>
              ) : anterior ? (
                <>
                  <h2>Afiche de adopción anterior</h2>
                  <p>
                    Este encargo se creó en el generador de afiches. Puedes retomarlo desde la ficha
                    de la mascota.
                  </p>
                  <Link to={`/albergue/mascotas?afiche=${anterior.mascota}&pedido=${anterior.id}`}>
                    Abrir afiche original
                  </Link>
                </>
              ) : mascotaProgramada ? (
                <>
                  <ShelterFormCard title="Programar afiche de mascota" icon="calendar" heading="h2">
                    <HorarioPublicacion
                      obligatorio
                      guardar={async horario => {
                        const nuevo = await crearPublicacion(
                          mascotaProgramada,
                          horario ?? undefined
                        );
                        setSearch({ pedido: String(nuevo.id) });
                      }}
                    />
                  </ShelterFormCard>
                </>
              ) : (
                <p className="publicaciones__estado-encargo" role="status">
                  <PetlyIcon name="file" />
                  {id && !error
                    ? 'Cargando encargo…'
                    : 'Selecciona un post para ver su estado y su contenido.'}
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  );
}
