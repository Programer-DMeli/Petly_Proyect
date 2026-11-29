import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Feedback from '../../components/Feedback';
import PetlyIcon, { type PetlyIconName } from '../../components/PetlyIcon';
import PrivateDjangoImage from '../../components/PrivateDjangoImage';
import CasoExitoInteracciones from './CasoExitoInteracciones';
import OpinionesAlbergue from './OpinionesAlbergue';
import DatosAlberguePanel, { type VistaPerfil } from '../albergue/perfil/pages/DatosAlberguePanel';
import InfraestructuraPanel from '../albergue/perfil/pages/InfraestructuraPanel';
import { getSession, subscribe } from '../../services/session';
import { ApiError, djangoBase, errorMessage, mediaUrl, request, springBase } from '../../services/http';
import type { Shelter } from '../../services/types';
import './shelter-profile.css';

type FotoTestimonio = { id: number; descarga_url: string; mime_type: string };
type Testimonio = {
  id: number;
  albergue_id: number;
  mascota_nombre: string;
  albergue_nombre: string;
  historia: string;
  publicado_en: string;
  destacado: boolean;
  fotos: FotoTestimonio[];
};
type Pagina<T> = { results: T[]; next: string | null };
type Coleccion<T> = T[] | Pagina<T>;
type Resena = {
  id: number;
  calificacion: number;
  comentario: string;
  respuesta_albergue: string | null;
  creado_en: string;
};
type ResumenResenas = {
  albergue_id: number;
  promedio: number;
  total: number;
  resenas: Resena[];
};

const API = '/api/contratos/casos-exito/destacados/';

function rows<T>(data: Coleccion<T>) {
  return Array.isArray(data) ? data : data.results;
}

async function cargarDestacados(albergueId: number, signal?: AbortSignal) {
  const todos: Testimonio[] = [];
  let pagina = 1;
  let siguiente: string | null;
  do {
    const respuesta = await request<Coleccion<Testimonio>>(
      djangoBase,
      `${API}?albergue_id=${albergueId}&page=${pagina}&page_size=100`,
      { signal },
      false,
    );
    todos.push(...rows(respuesta));
    siguiente = Array.isArray(respuesta) ? null : respuesta.next;
    pagina += 1;
  } while (siguiente);
  return todos;
}

function fecha(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('es-PE', { dateStyle: 'long' }).format(date);
}

function PerfilFoto({ url, privada, nombre }: { url?: string; privada?: string; nombre: string }) {
  const [fallida, setFallida] = useState(false);
  return <div className="shelter-profile__photo">
    {privada ? <PrivateDjangoImage src={privada} alt={`Foto de ${nombre}`} /> : url && !fallida
      ? <img src={url} alt={`Foto de ${nombre}`} referrerPolicy="no-referrer" onError={() => setFallida(true)} />
      : <span aria-hidden="true" className="shelter-profile__photo-placeholder"><PetlyIcon name="paw" /></span>}
  </div>;
}

function PerfilDatos({ perfil }: { perfil: VistaPerfil['datos'] }) {
  const datos: { etiqueta: string; valor: string; icono: PetlyIconName; href?: string }[] = [
    { etiqueta: 'Dirección', valor: perfil.direccion, icono: 'home' },
    { etiqueta: 'Horario de atención', valor: perfil.horario_atencion, icono: 'calendar' },
    { etiqueta: 'Teléfono', valor: perfil.telefono, icono: 'phone', href: `tel:${perfil.telefono}` },
    { etiqueta: 'Correo electrónico', valor: perfil.email, icono: 'mail', href: `mailto:${perfil.email}` },
    { etiqueta: 'Sitio web', valor: perfil.sitio_web, icono: 'globe',
      href: /^https?:\/\//i.test(perfil.sitio_web) ? perfil.sitio_web : undefined },
  ];
  const visibles = datos.filter(({ valor }) => valor?.trim());
  return <section className="shelter-profile__section" aria-labelledby="perfil-contacto-titulo">
    <h2 id="perfil-contacto-titulo"><PetlyIcon name="building" /> Ubicación y contacto</h2>
    {visibles.length > 0 ? <dl className="shelter-profile__details">
      {visibles.map(({ etiqueta, valor, icono, href }) => <div key={etiqueta}>
        <dt><PetlyIcon name={icono} /> {etiqueta}</dt>
        <dd>{href ? <a href={href} target={icono === 'globe' ? '_blank' : undefined} rel="noreferrer">
          {valor}
        </a> : valor}</dd>
      </div>)}
    </dl> : <p className="shelter-profile__empty">El albergue aún no ha añadido datos de contacto.</p>}
  </section>;
}

export default function PerfilAlberguePage({ gestion = false }: { gestion?: boolean }) {
  const { albergueId: parametro } = useParams();
  const albergueId = Number(parametro);
  const session = useSyncExternalStore(subscribe, getSession);
  const [perfil, setPerfil] = useState<Shelter | null>(null);
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const { hash } = location;
  const origenVista: unknown = location.state;
  const navigate = useNavigate();
  const [borrador, setBorrador] = useState<VistaPerfil>();
  const previsualizando = gestion && params.get('vista') === 'publica';
  const vista = previsualizando ? borrador?.datos ?? perfil : perfil;
  const mostrarGestion = gestion && !previsualizando;
  const perfilId = perfil?.id;
  const tituloVista = useRef<HTMLHeadingElement>(null);
  const editor = useRef<{ preview: () => Promise<void> }>(null);
  const verPerfil = useRef<HTMLButtonElement>(null);
  const estabaEnVista = useRef(false);
  const [testimonios, setTestimonios] = useState<Testimonio[]>([]);
  const [indice, setIndice] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [testimoniosCargando, setTestimoniosCargando] = useState(true);
  const [testimoniosError, setTestimoniosError] = useState('');
  const [resumenResenas, setResumenResenas] = useState<ResumenResenas | null>(null);
  const [resenasCargando, setResenasCargando] = useState(true);
  const [resenasError, setResenasError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError('');
    setPerfil(null);
    async function cargar() {
      try {
        if (!gestion && (!Number.isSafeInteger(albergueId) || albergueId < 1)) {
          setError('El perfil del albergue no es válido.');
          return;
        }
        const perfilActual = await request<Shelter>(
          djangoBase,
          gestion ? '/api/albergues/mi-perfil/' : `/api/albergues/${albergueId}/publico/`,
          { signal, cache: 'no-store' },
          gestion,
        );
        if (!signal.aborted) setPerfil(perfilActual);
      } catch (cause) {
        if (!signal.aborted && !(gestion && cause instanceof ApiError && cause.status === 404)) {
          setError(errorMessage(cause));
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void cargar();
    return () => controller.abort();
  }, [albergueId, gestion]);

  useEffect(() => {
    if (!perfilId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setTestimonios([]);
    setResumenResenas(null);
    setIndice(0);
    setTestimoniosCargando(true);
    setTestimoniosError('');
    setResenasCargando(true);
    setResenasError('');
    void cargarDestacados(perfilId, signal)
      .then(result => { if (!signal.aborted) setTestimonios(result); })
      .catch(cause => { if (!signal.aborted) setTestimoniosError(errorMessage(cause)); })
      .finally(() => { if (!signal.aborted) setTestimoniosCargando(false); });
    void request<ResumenResenas>(springBase, `/api/albergues/${perfilId}/resenas`, { signal }, false)
      .then(result => { if (!signal.aborted) setResumenResenas(result); })
      .catch(cause => { if (!signal.aborted) setResenasError(errorMessage(cause)); })
      .finally(() => { if (!signal.aborted) setResenasCargando(false); });
    return () => controller.abort();
  }, [perfilId]);

  useEffect(() => {
    if (loading) return;
    if (previsualizando) tituloVista.current?.focus();
    else if (estabaEnVista.current) verPerfil.current?.focus();
    else if (mostrarGestion && ['#contacto-publico', '#editar-perfil'].includes(hash)) {
      document.getElementById(hash.slice(1))?.focus();
    }
    estabaEnVista.current = previsualizando;
  }, [previsualizando, loading, mostrarGestion, hash]);

  function abrirVistaPrevia(nuevaVista: VistaPerfil) {
    setBorrador(nuevaVista);
    setParams({ vista: 'publica' }, { state: 'editor-perfil' });
  }

  const testimonio = testimonios[indice];
  const anterior = () => setIndice(actual => (actual - 1 + testimonios.length) % testimonios.length);
  const siguiente = () => setIndice(actual => (actual + 1) % testimonios.length);

  const fechaResena = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' }).format(date);
  };

  const fotoNueva = previsualizando ? borrador?.foto : undefined;
  const fotoPrivada = gestion && perfil?.activo === false && !fotoNueva ? perfil.foto_perfil_url ?? undefined : undefined;
  const foto = fotoNueva ?? mediaUrl(perfil?.foto_perfil_url || perfil?.foto_url);
  const nombre = vista?.nombre.trim() || 'Perfil del albergue';

  return <section className="shelter-profile" aria-label="Perfil del albergue">
    <Feedback error={error} />
    {previsualizando && <div className="shelter-profile__preview-bar">
      <div>
        <strong>Vista previa del perfil público</strong>
        <p>{borrador ? 'Guarda el perfil para publicar los cambios.' : 'Así se muestran los datos guardados.'}</p>
      </div>
      <button className="secondary" type="button" onClick={() => {
        if (origenVista === 'editor-perfil') void navigate(-1);
        else setParams({}, { replace: true });
      }}>
        <PetlyIcon name="left" /> Volver a editar
      </button>
    </div>}
    {loading ? <p role="status">Cargando perfil del albergue…</p>
      : !error && <>
        <header className={`shelter-profile__hero${previsualizando ? ' shelter-profile__hero--preview' : ''}`}>
          <PerfilFoto key={foto} url={foto} privada={fotoPrivada} nombre={nombre} />
          <div className="shelter-profile__intro">
            <p className="shelter-profile__label">Perfil del albergue</p>
            <h1 ref={tituloVista} tabIndex={previsualizando ? -1 : undefined}>{nombre}</h1>
            <p className="shelter-profile__description">
              {vista?.descripcion?.trim() || 'Este albergue todavía no ha añadido una descripción.'}
            </p>
            {mostrarGestion && <div className="shelter-profile__actions">
              <a className="button" href="#editar-perfil"><PetlyIcon name="file" /> Editar perfil</a>
              <button className="secondary" type="button" ref={verPerfil} onClick={() => void editor.current?.preview()}>
                <PetlyIcon name="forward" /> Ver perfil público
              </button>
            </div>}
          </div>
        </header>

        {vista && <div className="shelter-profile__grid">
          <PerfilDatos perfil={vista} />
          <section className="shelter-profile__section" aria-labelledby="testimonios-destacados-titulo">
            <h2 id="testimonios-destacados-titulo"><PetlyIcon name="heart" /> Testimonios destacados</h2>
            {perfilId && testimoniosCargando ? <p role="status">Cargando testimonios…</p>
              : testimoniosError ? <Feedback error={testimoniosError} />
              : testimonio ? <div className="testimonials-carousel" aria-roledescription="carrusel">
              <button type="button" className="secondary testimonials-carousel__arrow"
                aria-label="Ver testimonio anterior" disabled={testimonios.length < 2} onClick={anterior}>
                <span aria-hidden="true">←</span>
              </button>
              <article className="testimonials-carousel__content" aria-live="polite">
                <div className="success-story-card__heading">
                  <div>
                    <h3>{testimonio.mascota_nombre}</h3>
                    <p className="muted">Adoptada con {nombre}</p>
                  </div>
                  <time dateTime={testimonio.publicado_en}>{fecha(testimonio.publicado_en)}</time>
                </div>
                <p className="case-story">{testimonio.historia}</p>
                {testimonio.fotos.length > 0 && <div className="case-story-photos">
                  {testimonio.fotos.map((foto, fotoIndex) => <figure key={foto.id}>
                    <img src={mediaUrl(foto.descarga_url)}
                      alt={`Foto ${fotoIndex + 1} de ${testimonio.mascota_nombre}`} loading="lazy" />
                  </figure>)}
                </div>}
                {!gestion && <CasoExitoInteracciones casoId={testimonio.id} />}
                <p className="testimonials-carousel__position" aria-label={`Testimonio ${indice + 1} de ${testimonios.length}`}>
                  {indice + 1} de {testimonios.length}
                </p>
              </article>
              <button type="button" className="secondary testimonials-carousel__arrow"
                aria-label="Ver siguiente testimonio" disabled={testimonios.length < 2} onClick={siguiente}>
                <span aria-hidden="true">→</span>
              </button>
            </div> : <p className="shelter-profile__empty">
              Este albergue todavía no tiene testimonios destacados.
            </p>}
            <Link className="shelter-profile__stories-link" to={mostrarGestion ? '/albergue/testimonios' : '/historias-exito'}>
              {mostrarGestion ? 'Gestionar testimonios' : 'Ver todas las historias de adopción'}
              <PetlyIcon name="forward" />
            </Link>
          </section>
        </div>}
        {perfilId && <section className="shelter-profile__section shelter-reviews" aria-labelledby="resenas-albergue-titulo">
          <div className="shelter-reviews__heading">
            <div>
              <h2 id="resenas-albergue-titulo"><PetlyIcon name="star" /> Reseñas de {nombre}</h2>
            </div>
            <div className="shelter-reviews__summary" aria-live="polite">
              {resenasCargando ? <span role="status">Cargando reseñas…</span>
                : resumenResenas && <>
                  <strong>{Number(resumenResenas.promedio).toFixed(2)} <span aria-hidden="true">★</span></strong>
                  <span>{resumenResenas.total} {resumenResenas.total === 1 ? 'reseña' : 'reseñas'}</span>
                </>}
            </div>
          </div>
          {resenasError && <Feedback error={resenasError} />}
          {session?.identity.rol === 'ADOPTANTE' && <>
            <OpinionesAlbergue key={`${session.identity.id}-${albergueId}`} albergueId={albergueId} permitirPublicar={false} />
            <p className="muted"><Link to="/adoptante/solicitudes">Ir a Mis solicitudes</Link> para reseñar una adopción cerrada.</p>
          </>}

          {resenasCargando ? null : resumenResenas?.resenas.length ? <div className="shelter-reviews__list">
            {resumenResenas.resenas.map(resena => <article className="shelter-review" key={resena.id}>
              <div className="shelter-review__heading">
                <span aria-label={`${resena.calificacion} de 5 estrellas`} className="shelter-review__stars">
                  {'★'.repeat(resena.calificacion)}{'☆'.repeat(5 - resena.calificacion)}
                </span>
                <time dateTime={resena.creado_en}>{fechaResena(resena.creado_en)}</time>
              </div>
              <p>{resena.comentario}</p>
              {resena.respuesta_albergue && <aside className="shelter-review__reply">
                <strong>Respuesta de {nombre}</strong>
                <p>{resena.respuesta_albergue}</p>
              </aside>}
            </article>)}
          </div> : resumenResenas && <p className="shelter-profile__empty">Todavía no hay reseñas para este albergue.</p>}
        </section>}
        {gestion && <div className="shelter-profile__management" hidden={previsualizando}>
          <DatosAlberguePanel ref={editor} shelter={perfil} onSave={value => { setPerfil(value); setBorrador(undefined); }}
            onPreview={abrirVistaPrevia} />
          {perfilId && <InfraestructuraPanel key={perfilId} shelterId={perfilId} />}
        </div>}
      </>}
  </section>;
}
