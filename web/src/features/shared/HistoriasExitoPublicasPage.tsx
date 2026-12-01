import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../components/Feedback';
import PetlyIcon from '../../components/PetlyIcon';
import { djangoBase, errorMessage, mediaUrl, request } from '../../services/http';
import CasoExitoInteracciones from './CasoExitoInteracciones';

type FotoPublicada = { id: number; descarga_url: string; mime_type: string };
type HistoriaPublicada = {
  id: number;
  albergue_id: number;
  mascota_nombre: string;
  albergue_nombre: string;
  historia: string;
  publicado_en: string;
  fotos: FotoPublicada[];
};
type Page = { results: HistoriaPublicada[]; next: string | null };

const API = '/api/contratos/casos-exito/publicados/';
const PAGE_SIZE = 12;

function paginaSiguiente(next: string | null) {
  if (!next) return null;
  const page = Number(new URL(next, djangoBase).searchParams.get('page'));
  return Number.isSafeInteger(page) && page > 0 ? page : null;
}

function fechaPublicacion(value: string) {
  const fecha = new Date(value);
  if (Number.isNaN(fecha.getTime())) return value;
  return new Intl.DateTimeFormat('es-PE', { dateStyle: 'long' }).format(fecha);
}

function FotoHistoria({ foto, nombre, index }: { foto?: FotoPublicada; nombre: string; index: number }) {
  const [fallo, setFallo] = useState(false);
  return <figure className="success-story-post__photo">
    {foto && !fallo ? <img src={mediaUrl(foto.descarga_url)} alt={`Foto ${index + 1} de ${nombre}`} loading="lazy" onError={() => setFallo(true)} />
      : <div className="success-story-post__photo-placeholder"><PetlyIcon name="paw" /><span>Fotografía no disponible</span></div>}
  </figure>;
}

export default function HistoriasExitoPublicasPage() {
  const [historias, setHistorias] = useState<HistoriaPublicada[]>([]);
  const [siguientePagina, setSiguientePagina] = useState<number | null>(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async (pagina: number, anexar: boolean, signal?: AbortSignal) => {
    if (anexar) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const response = await request<Page>(
        djangoBase,
        `${API}?page=${pagina}&page_size=${PAGE_SIZE}`,
        { signal },
        false,
      );
      setHistorias(actuales => anexar ? [...actuales, ...response.results] : response.results);
      setSiguientePagina(paginaSiguiente(response.next));
    } catch (cause) {
      if (!signal?.aborted) setError(errorMessage(cause));
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void cargar(1, false, controller.signal);
    return () => controller.abort();
  }, [cargar]);

  return <section className="success-stories-page">
    <header className="success-stories-heading">
      <div className="success-stories-intro">
        <p className="eyebrow">Historias que unen</p>
        <h1>Una adopción,<br /> una nueva historia<span className="success-stories-title-heart"><PetlyIcon name="heart" /></span></h1>
        <p>Conoce las experiencias de adoptantes y albergues que comparten con la comunidad Petly.</p>
        <Link className="button" to="/registro">Quiero adoptar <PetlyIcon name="forward" /></Link>
        <ul className="success-stories-benefits">
          <li><PetlyIcon name="heart" /><span>Experiencias reales <small>de nuestra comunidad</small></span></li>
          <li><PetlyIcon name="users" /><span>Adopciones responsables</span></li>
          <li><PetlyIcon name="paw" /><span>Historias que inspiran</span></li>
        </ul>
      </div>
      <span className="success-stories-paws" aria-hidden="true">
        <PetlyIcon name="paw" /><PetlyIcon name="paw" /><PetlyIcon name="paw" />
      </span>
      <div className="success-stories-cover">
        <img src="/images/historias-adopcion-referencia.png" alt="Una adoptante abraza a su perro" />
      </div>
    </header>

    <section className="success-stories-content" aria-labelledby="success-stories-title">
      <div className="success-stories-section-heading">
        <h2 id="success-stories-title">
          <PetlyIcon name="rays" />
          <span>Historias que dejan huella</span>
          <PetlyIcon name="rays" />
        </h2>
        <p>Pequeños encuentros que transforman grandes vidas.</p>
      </div>
      <Feedback error={error} />
      {loading ? <p role="status">Cargando historias…</p>
        : historias.length === 0 ? !error && <div className="success-stories-empty">
          <span className="success-stories-empty-icon"><PetlyIcon name="book" /><PetlyIcon name="heart" /></span>
          <div className="success-stories-empty-copy">
            <h3>Las grandes historias están por comenzar</h3>
            <p>Pronto podrás conocer las experiencias de nuestra comunidad de adoptantes.</p>
          </div>
        </div>
          : <div className={`success-stories-grid${historias.length === 1 ? ' success-stories-grid--single' : historias.length === 2 ? ' success-stories-grid--pair' : ''}`}>
            {historias.map(historia => <article className="card success-story-card success-story-post" key={historia.id}>
              <header className="success-story-post__header">
                <span className="success-story-post__avatar" aria-hidden="true"><PetlyIcon name="paw" /></span>
                <div className="success-story-post__identity">
                  <h3>{historia.mascota_nombre}</h3>
                  <p>Una historia de <Link to={`/albergues/${historia.albergue_id}`}>{historia.albergue_nombre}</Link></p>
                </div>
                <time dateTime={historia.publicado_en}><PetlyIcon name="calendar" />{fechaPublicacion(historia.publicado_en)}</time>
              </header>
              <div className="success-story-post__content">
                <div className="case-story-photos">
                  {historia.fotos.length ? historia.fotos.map((foto, index) => <FotoHistoria key={foto.id} foto={foto} nombre={historia.mascota_nombre} index={index} />) : <FotoHistoria nombre={historia.mascota_nombre} index={0} />}
                </div>
                <p className="case-story success-story-post__caption">{historia.historia}</p>
              </div>
              <CasoExitoInteracciones casoId={historia.id} compacto />
            </article>)}
          </div>}
      {siguientePagina !== null && !loading && (historias.length > 0 || error) && <button type="button" className="secondary"
        disabled={loadingMore} onClick={() => void cargar(siguientePagina, historias.length > 0)}>
        {loadingMore ? 'Cargando…' : historias.length ? 'Ver más historias' : 'Reintentar'}
      </button>}
    </section>
  </section>;
}
