import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import PrivateDjangoImage from '../../../../components/PrivateDjangoImage';
import {
  categoriasGaleria,
  listarGaleria,
  quitarImagenGaleria,
  type ImagenGaleria,
} from '../../../../services/galeriaApi';
import { downloadDjango, errorMessage } from '../../../../services/http';
import type { Page } from '../../../../services/types';
import ShelterFormCard from '../ShelterFormCard';
import './galeria.css';

const fechaLima = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});

function TarjetaGaleria({
  imagen,
  quitar,
}: {
  imagen: ImagenGaleria;
  quitar: () => Promise<void>;
}) {
  const [volteada, setVolteada] = useState(false);
  const [interactuada, setInteractuada] = useState(false);
  const [visible, setVisible] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [ocupada, setOcupada] = useState(false);
  const [error, setError] = useState('');
  const operacion = useRef(false);
  const tarjeta = useRef<HTMLElement>(null);
  const giro = useRef<HTMLButtonElement>(null);
  const confirmarBoton = useRef<HTMLButtonElement>(null);
  const quitarBoton = useRef<HTMLButtonElement>(null);
  const detallesId = `galeria-detalles-${imagen.id}`;

  useEffect(() => {
    const nodo = tarjeta.current;
    if (!nodo || visible) return;
    const observer = new IntersectionObserver(
      ([entrada]) => {
        if (entrada?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(nodo);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (confirmar) confirmarBoton.current?.focus();
  }, [confirmar]);

  async function ejecutar(accion: () => Promise<void>) {
    if (operacion.current) return;
    operacion.current = true;
    setOcupada(true);
    setError('');
    try {
      await accion();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      operacion.current = false;
      setOcupada(false);
    }
  }

  function mostrarImagen() {
    setVolteada(false);
    setConfirmar(false);
    giro.current?.focus();
  }

  return (
    <article
      ref={tarjeta}
      className="galeria-tarjeta"
      aria-label={imagen.titulo}
      data-interactuada={interactuada}
      onKeyDown={event => {
        if (event.key === 'Escape' && volteada) {
          event.preventDefault();
          mostrarImagen();
        }
      }}
    >
      <header className="galeria-tarjeta__cabecera">
        <div className="galeria-tarjeta__identidad">
          <span className="galeria-tarjeta__categoria" data-categoria={imagen.categoria}>
            {categoriasGaleria[imagen.categoria]}
          </span>
          <h2>{imagen.titulo}</h2>
        </div>
        <button
          className="secondary"
          type="button"
          ref={giro}
          aria-controls={detallesId}
          aria-expanded={volteada}
          onClick={() => {
            setInteractuada(true);
            if (volteada) mostrarImagen();
            else setVolteada(true);
          }}
        >
          <PetlyIcon name={volteada ? 'left' : 'right'} />{' '}
          {volteada ? 'Ver imagen' : 'Ver detalles'}
        </button>
      </header>
      <div className="galeria-tarjeta__giro">
        <div className="galeria-tarjeta__frente" aria-hidden={volteada} inert={volteada}>
          {visible ? (
            <PrivateDjangoImage src={imagen.png_url} alt={`Afiche de ${imagen.titulo}`} />
          ) : (
            <span>Cargando afiche…</span>
          )}
        </div>
        <div
          className="galeria-tarjeta__reverso"
          id={detallesId}
          aria-hidden={!volteada}
          inert={!volteada}
        >
          {imagen.desactualizada && (
            <p className="galeria-tarjeta__aviso"><PetlyIcon name="alert" /> Afiche desactualizado</p>
          )}
          <dl>
            <div>
              <dt>Categoría</dt>
              <dd>{categoriasGaleria[imagen.categoria]}</dd>
            </div>
            <div>
              <dt>PNG listo el (hora de Lima)</dt>
              <dd>
                <time dateTime={imagen.lista_en}>
                  {fechaLima.format(new Date(imagen.lista_en))}
                </time>
              </dd>
            </div>
            <div>
              <dt>Guardado el (hora de Lima)</dt>
              <dd>
                <time dateTime={imagen.guardada_en}>
                  {fechaLima.format(new Date(imagen.guardada_en))}
                </time>
              </dd>
            </div>
            {imagen.mascota_nombre && (
              <div>
                <dt>Mascota</dt>
                <dd>{imagen.mascota_nombre}</dd>
              </div>
            )}
            {imagen.evento_titulo && (
              <div>
                <dt>Evento</dt>
                <dd>{imagen.evento_titulo}</dd>
              </div>
            )}
          </dl>
          <div className="galeria-tarjeta__acciones">
            <button
              type="button"
              disabled={ocupada}
              onClick={() =>
                void ejecutar(() =>
                  downloadDjango(imagen.png_url, `petly-galeria-${imagen.id}.png`)
                )
              }
            >
              Descargar PNG
            </button>
            {imagen.pedido_id ? (
              <Link
                className="button secondary"
                to={`/albergue/publicaciones?pedido=${imagen.pedido_id}`}
              >
                Ver publicación
              </Link>
            ) : (
              <p>La publicación original ya no está disponible.</p>
            )}
          </div>
          <button
            ref={quitarBoton}
            className="secondary galeria-tarjeta__quitar"
            type="button"
            aria-expanded={confirmar}
            disabled={ocupada}
            onClick={() => setConfirmar(!confirmar)}
          >
            Quitar de mi galería
          </button>
          {confirmar && (
            <div className="galeria-tarjeta__confirmar">
              <p>¿Quitar esta imagen de tu galería?</p>
              <div className="galeria-tarjeta__acciones">
                <button
                  ref={confirmarBoton}
                  type="button"
                  disabled={ocupada}
                  onClick={() => void ejecutar(quitar)}
                >
                  Quitar imagen
                </button>
                <button
                  className="secondary"
                  type="button"
                  disabled={ocupada}
                  onClick={() => {
                    setConfirmar(false);
                    quitarBoton.current?.focus();
                  }}
                >
                  Conservar imagen
                </button>
              </div>
            </div>
          )}
          <Feedback error={error} />
        </div>
      </div>
    </article>
  );
}

export default function GaleriaPage() {
  const [filtros, setFiltros] = useSearchParams();
  const consulta = filtros.get('q') ?? '';
  const [busqueda, setBusqueda] = useState(consulta);
  const [pagina, setPagina] = useState<Page<ImagenGaleria> | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const [revision, setRevision] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const categoria = filtros.get('categoria');
  const imagen = filtros.get('imagen');
  const numero = Number(filtros.get('page') || 1);

  useEffect(() => setBusqueda(consulta), [consulta]);

  useEffect(() => {
    const controller = new AbortController();
    setCargando(true);
    setError('');
    void listarGaleria(filtros, controller.signal)
      .then(respuesta => {
        if (!controller.signal.aborted) setPagina(respuesta);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargando(false);
      });
    return () => controller.abort();
  }, [filtros, revision]);

  async function quitar(id: number) {
    await quitarImagenGaleria(id);
    titulo.current?.focus();
    setExito('Imagen retirada de tu galería.');
    if (imagen) setFiltros({});
    else if (pagina?.results.length === 1 && numero > 1) cambiarPagina(numero - 1);
    else setRevision(valor => valor + 1);
  }

  function cambiarPagina(valor: number) {
    const params = new URLSearchParams(filtros);
    params.set('page', String(valor));
    setFiltros(params);
  }

  return (
    <section className="card galeria" aria-labelledby="galeria-titulo">
      <header className="galeria__cabecera">
        <span>
          <PetlyIcon name="camera" />
        </span>
        <div>
          <h1 ref={titulo} id="galeria-titulo" tabIndex={-1}>
            Mi galería
          </h1>
          <p>Imágenes que guardaste de tus publicaciones.</p>
        </div>
      </header>
      <ShelterFormCard title="Explorar afiches" heading="h2" icon="filter" className="galeria__controles">
        <form
          className="galeria__buscador"
          role="search"
          onSubmit={event => {
            event.preventDefault();
            const q = busqueda.trim();
            setFiltros({ ...(q ? { q } : {}), ...(categoria ? { categoria } : {}) });
          }}
        >
          <label htmlFor="galeria-buscar">Buscar en mi galería</label>
          <div className="galeria__campo">
            <input
              ref={campoBusqueda}
              id="galeria-buscar"
              type="search"
              maxLength={150}
              value={busqueda}
              onChange={event => setBusqueda(event.target.value)}
              placeholder="Título, mascota o evento"
            />
            <button type="submit"><PetlyIcon name="search" /> Buscar</button>
          </div>
        </form>
        <div className="galeria__categorias">
          <span id="galeria-categorias">Categoría</span>
          <div className="galeria__filtros" role="group" aria-labelledby="galeria-categorias">
            <button
              type="button"
              aria-pressed={!categoria}
              onClick={() => setFiltros(consulta ? { q: consulta } : {})}
            >
              {!categoria && <PetlyIcon name="check" />}
              Todos
            </button>
            {Object.entries(categoriasGaleria).map(([codigo, nombre]) => (
              <button
                type="button"
                key={codigo}
                aria-pressed={categoria === codigo}
                onClick={() => setFiltros({ categoria: codigo, ...(consulta ? { q: consulta } : {}) })}
              >
                {categoria === codigo && <PetlyIcon name="check" />}
                {nombre}
              </button>
            ))}
          </div>
        </div>
      </ShelterFormCard>
      {imagen && (
        <Link className="button secondary galeria__volver" to="/albergue/galeria">
          <PetlyIcon name="left" /> Ver toda mi galería
        </Link>
      )}
      <Feedback error={error} success={exito} />
      {cargando ? (
        <p role="status">Cargando tu galería…</p>
      ) : error ? (
        <button className="secondary" type="button" onClick={() => setRevision(valor => valor + 1)}>
          Reintentar carga
        </button>
      ) : pagina?.results.length ? (
        <>
          <p className="galeria__total" role="status">
            {pagina.count === 1 ? '1 afiche' : `${pagina.count} afiches`}
          </p>
          <div className="galeria__cuadricula">
            {pagina.results.map(item => (
              <TarjetaGaleria key={item.id} imagen={item} quitar={() => quitar(item.id)} />
            ))}
          </div>
          {(pagina.previous || pagina.next) && (
            <nav className="galeria__paginas" aria-label="Páginas de Mi galería">
              <button
                type="button"
                className="secondary"
                disabled={!pagina.previous}
                onClick={() => cambiarPagina(numero - 1)}
              >
                Anterior
              </button>
              <span>Página {numero}</span>
              <button
                type="button"
                className="secondary"
                disabled={!pagina.next}
                onClick={() => cambiarPagina(numero + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
        </>
      ) : (
        <div className="galeria__vacio">
          <span className="galeria__vacio-icono"><PetlyIcon name={consulta || categoria ? 'search' : 'camera'} /></span>
          <p role="status">
            {imagen
              ? 'Esta imagen ya no está en tu galería.'
              : consulta || categoria
                ? 'No encontramos imágenes con esos filtros.'
                : 'Aún no has guardado imágenes.'}
          </p>
          {!imagen && !consulta && !categoria && (
            <Link className="button secondary" to="/albergue/publicaciones?vista=preparados">
              Ir a Posts preparados <PetlyIcon name="forward" />
            </Link>
          )}
          {!imagen && (consulta || categoria) && (
            <button className="secondary" type="button" onClick={() => {
              setFiltros({});
              campoBusqueda.current?.focus();
            }}>
              Limpiar filtros
            </button>
          )}
        </div>
      )}
    </section>
  );
}
