import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../../components/Feedback';
import PetlyIcon from '../../../components/PetlyIcon';
import { errorMessage, mediaUrl } from '../../../services/http';
import { getSession } from '../../../services/session';
import { alberguesDelSelector, type TarjetaAlbergue } from './datos';
import { rutaCatalogoAlbergue } from './rutas';
import { guardarAlbergueElegido } from './seleccion';
import './elegir-albergue.css';

const imagenes = '/images/elegir-albergue';
const valoracion = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function Bienvenida() {
  return (
    <header className="choose-shelter__hero">
      <h1 className="choose-shelter__brand"><PetlyIcon name="paw" /> Petly<span className="visually-hidden"> · Elegir Albergue</span></h1>
      <p className="choose-shelter__headline">
        <span>Tu próximo mejor</span><span>amigo te espera</span>
      </p>
      <div className="choose-shelter__intro">
        <div>
          <p>Cada mascota merece un hogar.</p>
          <a className="choose-shelter__arrow" href="#albergues-disponibles" aria-label="Ir a los albergues disponibles">↗</a>
        </div>
        <img src={`${imagenes}/campo.webp`} alt="" width="342" height="177" />
      </div>
      <div className="choose-shelter__family">
        <img src={`${imagenes}/familia.webp`} alt="" width="670" height="254" />
        <a className="choose-shelter__arrow" href="#albergues-disponibles" aria-label="Explorar los albergues disponibles">↗</a>
      </div>
      <figure className="choose-shelter__portrait">
        <img src={`${imagenes}/perro.webp`} alt="" width="305" height="186" />
        <figcaption>Lealtad en cada paso.</figcaption>
      </figure>
      <figure className="choose-shelter__portrait">
        <img src={`${imagenes}/gato.webp`} alt="" width="304" height="186" />
        <figcaption>Ternura que ronronea.</figcaption>
      </figure>
    </header>
  );
}

function Tarjeta({ perfil, disponibles, total, resenas }: TarjetaAlbergue) {
  const destino = perfil.nombre.trim().toLocaleLowerCase('es-PE') === 'refugio miscorazones'
    ? '/adoptante/catalogo'
    : rutaCatalogoAlbergue(perfil.id);
  const [foto, setFoto] = useState(() => mediaUrl(perfil.foto_perfil_url || perfil.foto_url));
  const estrellas = resenas ? Math.max(0, Math.min(5, Math.round(resenas.promedio))) : 0;
  return (
    <article className="choose-shelter-card">
      <div className="choose-shelter-card__header">
        <div className="choose-shelter-card__identity">
          <h3>{perfil.nombre}</h3>
          <p><PetlyIcon name="mapPin" /> {perfil.direccion || 'Ubicación por confirmar'}</p>
        </div>
        <div className="choose-shelter-card__photo">
          {foto ? (
            <img src={foto} alt={`Foto institucional de ${perfil.nombre}`} referrerPolicy="no-referrer"
              onError={() => {
                const alternativa = mediaUrl(perfil.foto_url);
                setFoto(foto !== alternativa ? alternativa : undefined);
              }} />
          ) : <span><PetlyIcon name="building" /> Sin foto institucional</span>}
        </div>
      </div>
      <div className="choose-shelter-card__numbers">
        <div className="choose-shelter-card__counts">
          <p>
            <strong>{disponibles ?? <span aria-label="Dato no disponible">—</span>}</strong>{' '}
            <span>{disponibles === 1 ? 'mascota disponible' : 'mascotas disponibles'}</span>
          </p>
          <p>
            <strong>{total ?? <span aria-label="Dato no disponible">—</span>}</strong>{' '}
            <span>Cantidad de mascotas</span>
          </p>
        </div>
        <p>
          {!resenas ? 'Reseñas no disponibles' : resenas.total === 0 ? 'Sin reseñas' : <>
            <strong>{valoracion.format(resenas.promedio)}</strong>
            <span><span className="choose-shelter-card__stars" aria-hidden="true">
              {'★'.repeat(estrellas)}{'☆'.repeat(5 - estrellas)}
            </span>
              <span className="visually-hidden">de 5 estrellas. </span>
              {resenas.total} {resenas.total === 1 ? 'reseña' : 'reseñas'}</span>
          </>}
        </p>
      </div>
      <Link className="button choose-shelter-card__action" to={destino}
        aria-label={`Ver albergue ${perfil.nombre}`}
        onClick={() => {
          const cuenta = getSession()?.identity;
          if (cuenta?.rol === 'ADOPTANTE') guardarAlbergueElegido(cuenta.id, perfil.id);
        }}>
        Ver albergue <span aria-hidden="true">↗</span>
      </Link>
    </article>
  );
}

export default function ElegirAlbergue() {
  const [tarjetas, setTarjetas] = useState<TarjetaAlbergue[]>();
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void alberguesDelSelector(signal)
      .then(result => { if (!signal.aborted) setTarjetas(result); })
      .catch(cause => { if (!signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [intento]);

  return (
    <div className="choose-shelter">
      <Bienvenida />
      <section aria-labelledby="albergues-disponibles">
        <h2 className="choose-shelter__title" id="albergues-disponibles" tabIndex={-1}>Albergues disponibles</h2>
        {error ? <div className="card">
          <Feedback error={error} />
          <button type="button" onClick={() => { setError(''); setIntento(value => value + 1); }}>Reintentar</button>
        </div> : !tarjetas ? <p role="status">Cargando albergues…</p>
          : tarjetas.length ? <div className="choose-shelter__grid">
            {tarjetas.map(tarjeta => <Tarjeta key={tarjeta.perfil.id} {...tarjeta} />)}
          </div> : <p role="status">Por el momento no hay albergues disponibles.</p>}
      </section>
    </div>
  );
}
