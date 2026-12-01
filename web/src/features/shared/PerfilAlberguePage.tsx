import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Feedback from '../../components/Feedback';
import PetlyIcon, { type PetlyIconName } from '../../components/PetlyIcon';
import PrivateDjangoImage from '../../components/PrivateDjangoImage';
import CasoExitoInteracciones from './CasoExitoInteracciones';
import ResenasPerfilAlbergue from './ResenasPerfilAlbergue';
import DatosAlberguePanel, { type VistaPerfil } from '../albergue/perfil/pages/DatosAlberguePanel';
import InfraestructuraPanel from '../albergue/perfil/pages/InfraestructuraPanel';
import { getSession, subscribe } from '../../services/session';
import { ApiError, djangoBase, errorMessage, mediaUrl, request } from '../../services/http';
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
      : <span aria-hidden="true" className="shelter-profile__photo-placeholder">
        <span className="shelter-profile__mark"><PetlyIcon name="home" /><PetlyIcon name="paw" /></span>
        <span>{nombre}</span>
      </span>}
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
  const web = visibles.find(({ etiqueta }) => etiqueta === 'Sitio web');
  const contacto = visibles.filter(({ etiqueta }) => etiqueta !== 'Sitio web');
  return <section className="shelter-profile__section shelter-profile__contact" aria-labelledby="perfil-contacto-titulo">
    <h2 id="perfil-contacto-titulo"><PetlyIcon name="mapPin" /> Ubicación y contacto</h2>
    {contacto.length > 0 ? <dl className="shelter-profile__details">
      {contacto.map(({ etiqueta, valor, icono, href }) => <div key={etiqueta}>
        <dt><PetlyIcon name={icono} /> {etiqueta}</dt>
        <dd>{href ? <a href={href} target={icono === 'globe' ? '_blank' : undefined} rel="noreferrer">
          {valor}
        </a> : valor}</dd>
      </div>)}
    </dl> : !web && <p className="shelter-profile__empty">El albergue aún no ha añadido datos de contacto.</p>}
    {web && <div className="shelter-profile__website"><PetlyIcon name="globe" /><span><strong>Sitio web</strong><br />
      {web.href ? <a href={web.href} target="_blank" rel="noreferrer">{web.valor}</a> : web.valor}
    </span>{web.href && <a className="shelter-profile__website-open" href={web.href} target="_blank" rel="noreferrer" aria-label="Abrir sitio web del albergue">↗</a>}</div>}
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
    setIndice(0);
    setTestimoniosCargando(true);
    setTestimoniosError('');
    void cargarDestacados(perfilId, signal)
      .then(result => { if (!signal.aborted) setTestimonios(result); })
      .catch(cause => { if (!signal.aborted) setTestimoniosError(errorMessage(cause)); })
      .finally(() => { if (!signal.aborted) setTestimoniosCargando(false); });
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

  const fotoNueva = previsualizando ? borrador?.foto : undefined;
  const fotoPrivada = gestion && perfil?.activo === false && !fotoNueva ? perfil.foto_perfil_url ?? undefined : undefined;
  const foto = fotoNueva ?? mediaUrl(perfil?.foto_perfil_url || perfil?.foto_url);
  const nombre = vista?.nombre.trim() || 'Perfil del albergue';

  const vistaPublica = !gestion || previsualizando;
  return <section className={`shelter-profile${vistaPublica ? ' shelter-profile--public' : ''}`} aria-label="Perfil del albergue">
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
        {vistaPublica && <Link className="shelter-profile__back" to="/adoptante/catalogo"><PetlyIcon name="left" /> Volver a albergues</Link>}
        <header className={`shelter-profile__hero${previsualizando ? ' shelter-profile__hero--preview' : ''}`}>
          <PerfilFoto key={foto} url={foto} privada={fotoPrivada} nombre={nombre} />
          <div className="shelter-profile__intro">
            <p className="shelter-profile__label">Perfil del albergue</p>
            {perfil?.activo && <span className="shelter-profile__status"><i /> Albergue activo</span>}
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
          {vistaPublica && <div className="shelter-profile__hero-pets" aria-hidden="true"><img src="/images/perfil-albergue-mascotas.png" alt="" /></div>}
        </header>

        {vista && <div className="shelter-profile__grid">
          <PerfilDatos perfil={vista} />
          <section className="shelter-profile__section shelter-profile__testimonials" aria-labelledby="testimonios-destacados-titulo">
            <div className="shelter-profile__section-heading"><h2 id="testimonios-destacados-titulo"><PetlyIcon name="star" /> Testimonios destacados</h2>
              <Link className="shelter-profile__stories-link" to={mostrarGestion ? '/albergue/testimonios' : '/historias-exito'}>
                {mostrarGestion ? 'Gestionar testimonios' : 'Ver todas las historias de adopción'} <PetlyIcon name="forward" />
              </Link>
            </div>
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
            </div> : <div className="shelter-profile__empty-story"><img src="/images/historia-adopcion-mascotas.png" alt="" />
              <p><strong>Este albergue todavía</strong><br />no tiene testimonios destacados.</p>
            </div>}
          </section>
        </div>}
        {perfilId && <ResenasPerfilAlbergue key={perfilId} albergueId={perfilId} nombre={nombre}
          cuenta={!gestion && session?.identity.rol === 'ADOPTANTE' ? session.identity.id : undefined} />}
        {gestion && <div className="shelter-profile__management" hidden={previsualizando}>
          <DatosAlberguePanel ref={editor} shelter={perfil} onSave={value => { setPerfil(value); setBorrador(undefined); }}
            onPreview={abrirVistaPrevia} />
          {perfilId && <InfraestructuraPanel key={perfilId} shelterId={perfilId} />}
        </div>}
      </>}
  </section>;
}
