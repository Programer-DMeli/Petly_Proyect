import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { django, errorMessage, json, mediaUrl } from '../../../../services/http';
import RevisionCasosExitoPage, { type CasoPublicado } from '../../../shared/RevisionCasosExitoPage';
import './testimonios.css';

type Albergue = { id: number; nombre: string };
type Coleccion<T> = T[] | { results: T[]; next: string | null };

const API = '/api/contratos/casos-exito/';

function rows<T>(data: Coleccion<T>) {
  return Array.isArray(data) ? data : data.results;
}

async function cargarPublicados(albergueId: number, signal?: AbortSignal) {
  const todos: CasoPublicado[] = [];
  let pagina = 1;
  let siguiente: string | null;
  do {
    const respuesta = await django<Coleccion<CasoPublicado>>(
      `${API}publicados/?albergue_id=${albergueId}&page=${pagina}&page_size=100`,
      { signal },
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
    : new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'America/Lima' }).format(date);
}

export default function GestionTestimoniosPage() {
  const [albergue, setAlbergue] = useState<Albergue | null>(null);
  const [testimonios, setTestimonios] = useState<CasoPublicado[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const operacion = useRef(false);
  const consulta = useRef<AbortController>(null);

  const cargar = useCallback(async () => {
    consulta.current?.abort();
    const controller = new AbortController();
    consulta.current = controller;
    const { signal } = controller;
    setLoading(true);
    setErrorCarga('');
    try {
      const perfil = await django<Albergue>('/api/albergues/mi-perfil/', { signal });
      if (signal.aborted) return;
      setAlbergue(perfil);
      const publicados = await cargarPublicados(perfil.id, signal);
      if (!signal.aborted) setTestimonios(publicados);
    } catch (cause) {
      if (!signal.aborted) setErrorCarga(errorMessage(cause));
    } finally {
      if (consulta.current === controller) consulta.current = null;
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
    return () => consulta.current?.abort();
  }, [cargar]);

  async function cambiarDestacado(testimonio: CasoPublicado) {
    if (operacion.current || consulta.current) return;
    operacion.current = true;
    const nuevoEstado = !testimonio.destacado;
    setBusyId(testimonio.id);
    setError('');
    setSuccess('');
    try {
      const { destacado } = await django<{ id: number; destacado: boolean }>(`${API}${testimonio.id}/destacar/`, {
        method: 'POST',
        body: json({ destacado: nuevoEstado }),
      });
      setTestimonios(actuales => actuales.map(actual => actual.id === testimonio.id
        ? { ...actual, destacado }
        : actual));
      setSuccess(destacado
        ? `La historia de ${testimonio.mascota_nombre} ahora aparece en tu perfil público.`
        : `La historia de ${testimonio.mascota_nombre} sigue publicada, pero ya no aparece en el carrusel.`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      operacion.current = false;
      setBusyId(null);
    }
  }

  return <section className="testimonials-management" aria-labelledby="testimonios-titulo">
    <header className="testimonios__hero">
      <span className="testimonios__hero-icono"><PetlyIcon name="heart" /></span>
      <div>
        <h1 id="testimonios-titulo">Testimonios destacados</h1>
        <p>Revisa las historias de adopción y elige cuáles aparecen en tu perfil público.</p>
      </div>
      {albergue && <Link className="button secondary" to={`/albergues/${albergue.id}`}>
        Ver perfil público de {albergue.nombre} <PetlyIcon name="forward" />
      </Link>}
    </header>
    <div className="testimonios__columnas">
      <RevisionCasosExitoPage role="ALBERGUE" onAprobada={caso => {
        setTestimonios(actuales => [caso, ...actuales.filter(actual => actual.id !== caso.id)]);
        if (consulta.current) void cargar();
      }} />
      <section className="testimonios__panel testimonios__publicadas" aria-labelledby="testimonios-publicados">
        <header className="testimonios__section-header">
          <div>
            <h2 id="testimonios-publicados"><PetlyIcon name="star" /> Historias publicadas</h2>
            <p className="testimonios__ayuda">Elige los testimonios que se muestran en el carrusel público.</p>
          </div>
          <button type="button" className="secondary" disabled={loading || busyId !== null} onClick={() => void cargar()}>
            <PetlyIcon name="refresh" /> Actualizar testimonios
          </button>
        </header>
        <Feedback error={errorCarga || error} success={success} />
        {loading && <p className="testimonios__estado" role="status">Cargando historias publicadas…</p>}
        {!loading && !errorCarga && testimonios.length === 0 && <p className="testimonios__estado" role="status">
            <PetlyIcon name="heart" /> Las historias aprobadas aparecerán aquí.
        </p>}
        {testimonios.length > 0 && <div className="testimonios__tarjetas">
            {testimonios.map(testimonio => <article className="testimonios__tarjeta" key={testimonio.id}
              aria-labelledby={`testimonio-${testimonio.id}`}>
              {testimonio.fotos.length > 0 && <div className="case-story-photos testimonios__fotos-publicadas">
                {testimonio.fotos.map((foto, index) => <figure key={foto.id}>
                  <img src={mediaUrl(foto.descarga_url)}
                    alt={`Foto ${index + 1} de ${testimonio.mascota_nombre}`} loading="lazy" />
                </figure>)}
              </div>}
              <div className="testimonios__tarjeta-header">
                <div>
                  <h3 id={`testimonio-${testimonio.id}`}>{testimonio.mascota_nombre}</h3>
                  <p className="testimonios__meta">Publicada <time dateTime={testimonio.publicado_en}>
                    {fecha(testimonio.publicado_en)}
                  </time></p>
                </div>
                {testimonio.destacado && <strong className="testimonios__destacada">
                  <PetlyIcon name="star" /> Destacada
                </strong>}
              </div>
              <p className="case-story">{testimonio.historia}</p>
              <button type="button" className={testimonio.destacado ? 'secondary testimonial-toggle' : 'testimonial-toggle'}
                aria-disabled={busyId === testimonio.id}
                disabled={loading || (busyId !== null && busyId !== testimonio.id)}
                onClick={() => void cambiarDestacado(testimonio)}>
                <PetlyIcon name={testimonio.destacado ? 'check' : 'star'} />
                {busyId === testimonio.id ? 'Guardando…' : testimonio.destacado ? 'Quitar del perfil público' : 'Destacar en el perfil público'}
              </button>
            </article>)}
          </div>}
      </section>
    </div>
  </section>;
}
