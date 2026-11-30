import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon, { type PetlyIconName } from '../../../../components/PetlyIcon';
import { contactoAfiche, crearPublicacion } from '../../../../services/afichesApi';
import { django, errorMessage, json, mediaUrl } from '../../../../services/http';
import { formatAge } from '../../../../services/formatAge';
import type { AdminPet, Page, Shelter, TipoRegistroClinico } from '../../../../services/types';
import {
  mascotasRegistradasPath,
  registrarMascotaPath,
  shelterProfilePath,
} from '../shelterHomeRoute';
import PosterMascota from './PosterMascota';
import CertificadosVeterinarios from './CertificadosVeterinarios';
import '../shelter-pets.css';

const estados = ['DISPONIBLE', 'EN_PROCESO', 'ADOPTADO'];
const tiposClinicos: Record<TipoRegistroClinico, string> = {
  VACUNACION: 'Vacunación',
  ESTERILIZACION: 'Esterilización',
  DESPARASITACION: 'Desparasitación',
};

export default function MascotasPanel() {
  const location = useLocation();
  if (location.hash === '#registrar-mascota') return <Navigate replace to={registrarMascotaPath} />;
  const state = location.state as { mascotaGuardada?: boolean } | null;
  const saved = state?.mascotaGuardada === true;
  return <MascotasRegistradas guardada={saved} />;
}

function MascotasRegistradas({ guardada }: { guardada: boolean }) {
  const navigate = useNavigate();
  const publicando = useRef(false);
  const [search, setSearch] = useSearchParams();
  const requestedPage = Number(search.get('pagina'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const posterId = Number(search.get('afiche')) || null;
  const pedidoId = Number(search.get('pedido')) || null;
  const [items, setItems] = useState<AdminPet[]>([]);
  const [next, setNext] = useState(false);
  const [shelter, setShelter] = useState<Shelter | null>(null);
  const [detail, setDetail] = useState<AdminPet | null>(null);
  const [loadedPosterPet, setLoadedPosterPet] = useState<AdminPet | null>(null);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [success, setSuccess] = useState(guardada ? 'Mascota guardada.' : '');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const posterPet =
    items.find(pet => pet.id === posterId) ??
    (loadedPosterPet?.id === posterId ? loadedPosterPet : null);
  const datosAfiche = shelter && contactoAfiche(shelter);
  const contactoListo = Boolean(datosAfiche?.telefono || datosAfiche?.email);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError('');
    void django<Page<AdminPet>>(`/api/mascotas/?page=${page}`, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setItems(result.results);
        setNext(result.next !== null);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setListError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, revision]);

  useEffect(() => {
    const controller = new AbortController();
    void django<Shelter>('/api/albergues/mi-perfil/', { signal: controller.signal })
      .then(setShelter)
      .catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!posterId || posterPet) return;
    const controller = new AbortController();
    void django<AdminPet>(`/api/mascotas/${posterId}/`, { signal: controller.signal })
      .then(pet => {
        if (!controller.signal.aborted) setLoadedPosterPet(pet);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [posterId, posterPet]);

  function setPage(value: number) {
    const params = new URLSearchParams(search);
    if (value > 1) params.set('pagina', String(value));
    else params.delete('pagina');
    setSearch(params);
  }

  function mostrarAfiche(mascota: number | null, pedido?: number) {
    const params = new URLSearchParams(search);
    if (mascota) params.set('afiche', String(mascota));
    else params.delete('afiche');
    if (pedido) params.set('pedido', String(pedido));
    else params.delete('pedido');
    setSearch(params, { replace: true });
  }

  async function abrirPublicacion(mascota: number) {
    if (publicando.current) return;
    publicando.current = true;
    setBusy(true);
    setError('');
    try {
      const pedido = await crearPublicacion(mascota);
      void navigate(`/albergue/publicaciones?pedido=${pedido.id}`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      publicando.current = false;
      setBusy(false);
    }
  }

  async function show(value: number) {
    setBusy(true);
    setError('');
    try {
      setDetail(await django<AdminPet>(`/api/mascotas/${value}/`));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function remove(pet: AdminPet) {
    if (!window.confirm(`¿Eliminar a ${pet.nombre}? Esta operación no se puede deshacer.`)) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await django(`/api/mascotas/${pet.id}/`, { method: 'DELETE' });
      setItems(previous => previous.filter(item => item.id !== pet.id));
      if (items.length === 1 && page > 1) setPage(page - 1);
      else setRevision(value => value + 1);
      setSuccess('Mascota eliminada.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function changeState(pet: AdminPet, estado: string) {
    if (!window.confirm(`¿Cambiar a ${pet.nombre} a ${estado.replaceAll('_', ' ')}?`)) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await django(`/api/mascotas/${pet.id}/cambiar-estado/`, {
        method: 'POST',
        body: json({ estado }),
      });
      setRevision(value => value + 1);
      setSuccess('Disponibilidad actualizada.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const controlsDisabled = busy || loading;
  const pageQuery = page > 1 ? `?pagina=${page}` : '';

  return (
    <section className="shelter-pets">
      <header className="card shelter-pets__heading">
        <h1>Mascotas registradas</h1>
        <Link className="button" to={registrarMascotaPath}>
          <PetlyIcon name="paw" /> Registrar mascota
        </Link>
      </header>
      <Feedback error={error || listError} success={success} />
      {loading && <p role="status">Cargando mascotas…</p>}
      {!loading && !listError && items.length === 0 && <p>Aún no hay mascotas registradas.</p>}
      <div
        className="shelter-pets__grid"
        aria-label="Mascotas de mi albergue"
        role="region"
        aria-busy={loading}
      >
        {items.map(pet => (
          <MascotaVolteante key={pet.id} pet={pet}>
            <button
              type="button"
              disabled={controlsDisabled}
              className="secondary"
              onClick={() => void show(pet.id)}
            >
              Ver mascota
            </button>
            <Link
              className="button secondary"
              to={`${mascotasRegistradasPath}/${pet.id}/editar${pageQuery}`}
            >
              Editar mascota
            </Link>
            <button
              type="button"
              disabled={
                controlsDisabled || !pet.foto_principal || !datosAfiche?.nombre || !contactoListo
              }
              className="secondary"
              onClick={() => void abrirPublicacion(pet.id)}
            >
              Generar afiche con IA
            </button>
            {pet.foto_principal && datosAfiche?.nombre && contactoListo && (
              <Link className="button secondary" to={`/albergue/publicaciones?mascota=${pet.id}`}>
                Programar afiche
              </Link>
            )}
            {!pet.foto_principal && <small>Añade una foto para generar el afiche.</small>}
            {shelter && !contactoListo && (
              <Link to={`${shelterProfilePath}#contacto-publico`}>Completar contacto público</Link>
            )}
            {estados
              .filter(estado => estado !== pet.estado)
              .map(estado => (
                <button
                  type="button"
                  disabled={controlsDisabled}
                  className="secondary"
                  key={estado}
                  onClick={() => void changeState(pet, estado)}
                >
                  Cambiar a {estado.replaceAll('_', ' ')}
                </button>
              ))}
            <button
              type="button"
              disabled={controlsDisabled}
              className="danger"
              onClick={() => void remove(pet)}
            >
              Eliminar mascota
            </button>
          </MascotaVolteante>
        ))}
      </div>
      <div className="actions shelter-pets__pagination" aria-label="Paginación de mascotas">
        <button
          type="button"
          disabled={controlsDisabled || page <= 1}
          onClick={() => setPage(page - 1)}
        >
          Página anterior
        </button>
        <span>Página {page}</span>
        <button
          type="button"
          disabled={controlsDisabled || !next}
          onClick={() => setPage(page + 1)}
        >
          Página siguiente
        </button>
        <button
          type="button"
          disabled={controlsDisabled}
          className="secondary"
          onClick={() => setRevision(value => value + 1)}
        >
          Actualizar mascotas
        </button>
      </div>
      {detail && <DetalleMascota key={detail.id} detail={detail} onClose={() => setDetail(null)} />}
      {posterPet && shelter && (
        <PosterMascota
          key={posterPet.id}
          pet={posterPet}
          shelter={shelter}
          pedidoId={pedidoId}
          onPedido={pedido => mostrarAfiche(posterPet.id, pedido)}
          onClose={() => mostrarAfiche(null)}
        />
      )}
    </section>
  );
}

function MascotaVolteante({ pet, children }: { pet: AdminPet; children: ReactNode }) {
  const [flipped, setFlipped] = useState(false);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const flipButton = useRef<HTMLButtonElement>(null);
  const photo = mediaUrl(pet.foto_principal);
  const titleId = `shelter-pet-${pet.id}-name`;
  const backId = `shelter-pet-${pet.id}-options`;

  return (
    <article
      className="shelter-pet-card"
      aria-labelledby={titleId}
      data-flipped={flipped}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !flipped) return;
        event.preventDefault();
        setFlipped(false);
        flipButton.current?.focus();
      }}
    >
      <h2 id={titleId} className="visually-hidden">
        {pet.nombre}
      </h2>
      <button
        className="shelter-pet-card__flip"
        type="button"
        ref={flipButton}
        aria-label={flipped ? `Volver a la foto de ${pet.nombre}` : `Ver opciones de ${pet.nombre}`}
        aria-controls={backId}
        aria-expanded={flipped}
        onClick={() => setFlipped(open => !open)}
      >
        <PetlyIcon name={flipped ? 'left' : 'right'} />
        {flipped ? 'Volver a la foto' : 'Ver opciones'}
      </button>
      <div className="shelter-pet-card__inner">
        <div className="shelter-pet-card__face shelter-pet-card__front" aria-hidden={flipped}>
          {photo && failedPhoto !== photo ? (
            <img
              src={photo}
              alt={`Fotografía de ${pet.nombre}`}
              onError={() => setFailedPhoto(photo)}
              loading="lazy"
            />
          ) : (
            <div className="shelter-pet-card__placeholder">
              <PetlyIcon name="paw" /> Sin fotografía
            </div>
          )}
          <div className="shelter-pet-card__name" aria-hidden="true">
            {pet.nombre}
          </div>
        </div>
        <div
          className="shelter-pet-card__face shelter-pet-card__back"
          id={backId}
          inert={!flipped}
          aria-hidden={!flipped}
        >
          <div className="shelter-pet-card__summary">
            <strong aria-hidden="true">{pet.nombre}</strong>
            <span className="badge">{pet.estado.replaceAll('_', ' ')}</span>
          </div>
          <div className="shelter-pet-card__options">{children}</div>
        </div>
      </div>
    </article>
  );
}

function etiquetaMascota(valor?: string) {
  if (!valor || valor === 'POR_EVAL') return 'Por evaluar';
  const texto = valor.replaceAll('_', ' ').toLocaleLowerCase('es');
  return texto.charAt(0).toLocaleUpperCase('es') + texto.slice(1);
}

function DetalleMascota({ detail, onClose }: { detail: AdminPet; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [fotoFallida, setFotoFallida] = useState(false);
  const foto = mediaUrl(detail.foto_principal);
  const edadEnMeses = detail.edad_anos == null && detail.edad_meses == null
    ? null : (detail.edad_anos ?? 0) * 12 + (detail.edad_meses ?? 0);
  const datos: { etiqueta: string; valor: string; icono: PetlyIconName }[] = [
    { etiqueta: 'Especie', valor: etiquetaMascota(detail.especie), icono: 'paw' },
    { etiqueta: 'Edad', valor: formatAge(edadEnMeses), icono: 'calendar' },
    { etiqueta: 'Tamaño', valor: etiquetaMascota(detail.tamanio), icono: 'ruler' },
    { etiqueta: 'Temperamento', valor: etiquetaMascota(detail.temperamento), icono: 'heart' },
    { etiqueta: 'Energía', valor: etiquetaMascota(detail.energia), icono: 'sparkle' },
  ];
  if (detail.raza?.trim()) datos.push({ etiqueta: 'Raza', valor: detail.raza, icono: 'identity' });

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="shelter-pet-detail"
      aria-labelledby="shelter-pet-detail"
      onClose={onClose}
    >
      <div className="shelter-pet-detail__content">
        <header className="shelter-pet-detail__header">
          <div>
            <h2 id="shelter-pet-detail">{detail.nombre}</h2>
            <span className="shelter-pet-detail__status" data-estado={detail.estado}>
              <PetlyIcon name="paw" /> {etiquetaMascota(detail.estado)}
            </span>
          </div>
          <button type="button" className="secondary shelter-pet-detail__close" onClick={() => dialog.current?.close()}>
            Cerrar detalle
          </button>
        </header>
        <div className="shelter-pet-detail__profile">
          <div className="shelter-pet-detail__photo">
            {foto && !fotoFallida ? (
              <img src={foto} alt={`Fotografía de ${detail.nombre}`} onError={() => setFotoFallida(true)} />
            ) : (
              <span><PetlyIcon name="paw" /> Sin fotografía</span>
            )}
          </div>
          <div className="shelter-pet-detail__about">
            {detail.descripcion?.trim() && <p>{detail.descripcion}</p>}
            <dl className="shelter-pet-detail__facts">
              {datos.map(dato => (
                <div key={dato.etiqueta}>
                  <dt><PetlyIcon name={dato.icono} /> {dato.etiqueta}</dt>
                  <dd>{dato.valor}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        {!!detail.registros_clinicos?.length && (
          <section className="shelter-pet-detail__history" aria-labelledby="shelter-pet-history">
            <h3 id="shelter-pet-history"><PetlyIcon name="pulse" /> Historial clínico</h3>
            <ul>
              {detail.registros_clinicos.map(registro => (
                <li key={registro.id}>
                  <span>{tiposClinicos[registro.tipo]}</span>
                  <time dateTime={registro.fecha}>
                    {registro.fecha.split('-').reverse().join('/')}
                  </time>
                </li>
              ))}
            </ul>
          </section>
        )}
        <CertificadosVeterinarios key={detail.id} mascotaId={detail.id} />
      </div>
    </dialog>
  );
}
