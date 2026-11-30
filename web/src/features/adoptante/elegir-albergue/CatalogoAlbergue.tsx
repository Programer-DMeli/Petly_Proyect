import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Form, Link, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import Feedback from '../../../components/Feedback';
import PetlyIcon from '../../../components/PetlyIcon';
import { ApiError, errorMessage } from '../../../services/http';
import type { Pet } from '../../../services/types';
import AyudaParaAdoptar from '../catalogo/components/AyudaParaAdoptar';
import CatalogoResultados from '../catalogo/components/CatalogoResultados';
import { consultaMascotas, perfilPublico, type PerfilPublicoAlbergue } from './datos';
import { rutaCatalogoAlbergue } from './rutas';

const pageSize = 12;

function VistaAlbergue({ id }: { id: number }) {
  const [params] = useSearchParams();
  const location = useLocation();
  const footerContent = useOutletContext<HTMLDivElement | null>();
  const [mascotas, setMascotas] = useState<Pet[]>();
  const updatePreview = useCallback((_id: string, items?: Pet[]) => setMascotas(items), []);
  const resultsId = 'mascotas-del-albergue';
  const grid = params.get('vista') === 'todos';
  const [perfil, setPerfil] = useState<PerfilPublicoAlbergue>();
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  const search = (params.get('search') ?? '').slice(0, 120);
  const requestedPage = Number(params.get('page'));
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 1_000_000 ? requestedPage : 1;
  const path = rutaCatalogoAlbergue(id);

  useEffect(() => {
    const state: unknown = location.state;
    if (state && typeof state === 'object' && 'focusResults' in state && state.focusResults === true) {
      const results = document.getElementById(resultsId);
      results?.focus({ preventScroll: true });
      results?.scrollIntoView({ block: 'start' });
    }
  }, [location.key, location.state]);

  function href(number: number, showGrid: boolean) {
    const query = new URLSearchParams();
    if (search) query.set('search', search);
    if (number > 1) query.set('page', String(number));
    if (showGrid) query.set('vista', 'todos');
    return query.size ? `${path}?${query.toString()}` : path;
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void perfilPublico(id, signal)
      .then(data => { if (!signal.aborted) setPerfil(data); })
      .catch(cause => {
        if (!signal.aborted) {
          setError(cause instanceof ApiError && cause.status === 404 ? 'Este albergue no está disponible.' : errorMessage(cause));
        }
      });
    return () => controller.abort();
  }, [id, intento]);

  return (
    <section className="catalog-page" id="catalogo" aria-labelledby="catalogo-albergue-titulo">
      <header className="card chosen-shelter__heading">
        <h2 id="catalogo-albergue-titulo">{perfil?.nombre ?? 'Catálogo del albergue'}</h2>
        {perfil && <>
          {perfil.direccion && <p><PetlyIcon name="mapPin" /> {perfil.direccion}</p>}
          {perfil.descripcion && <p className="chosen-shelter__description">{perfil.descripcion}</p>}
        </>}
        <Feedback error={error} />
        {error && <button type="button" onClick={() => { setError(''); setIntento(value => value + 1); }}>Reintentar</button>}
        {!perfil && !error && <p role="status">Cargando información del albergue…</p>}
      </header>
      {perfil && <div className="catalog-layout">
        <Form method="get" action={path} className="catalog-filters chosen-shelter__search" key={search}>
          {grid && <input type="hidden" name="vista" value="todos" />}
          <label htmlFor="buscar-mascota-albergue">Buscar mascota</label>
          <div>
            <input id="buscar-mascota-albergue" name="search" type="search" defaultValue={search} maxLength={120} />
            <button type="submit">Buscar</button>
            {search && <Link className="button secondary" to={path}>Limpiar búsqueda</Link>}
          </div>
        </Form>
        <CatalogoResultados id={resultsId} titulo="Mascotas del albergue"
          albergueId={id} grid={grid} page={page} pageSize={pageSize}
          request={number => consultaMascotas(id, new URLSearchParams({ search, page: String(number), pageSize: String(pageSize) }))}
          href={href} onPreview={updatePreview}
        />
      </div>}
      {footerContent && createPortal(<AyudaParaAdoptar mascotas={mascotas ?? []} />, footerContent)}
    </section>
  );
}

export default function CatalogoAlbergue() {
  const { albergueId = '' } = useParams();
  const id = Number(albergueId);
  return /^[1-9]\d*$/.test(albergueId) && Number.isSafeInteger(id)
    ? <VistaAlbergue key={id} id={id} />
    : <section className="card"><h1>Catálogo del albergue</h1><Feedback error="Este albergue no está disponible." /></section>;
}
