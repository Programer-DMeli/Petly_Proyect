import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetCard from '../../../../components/PetCard';
import { errorMessage, spring } from '../../../../services/http';
import type { Pet } from '../../../../services/types';
import { getSession, subscribe } from '../../../../services/session';
import { catalogRevision, readCatalogResult, saveCatalogResult, subscribeToCatalog } from '../catalogCache';
import CatalogoDestacado from './CatalogoDestacado';

type Resultado = { items: Pet[]; total: number };

const resultLifetime = 60_000;

function useResultados(request: string | null) {
  const userId = useSyncExternalStore(subscribe, () => getSession()?.identity.id);
  const revision = useSyncExternalStore(subscribeToCatalog, catalogRevision);
  const key = JSON.stringify([userId, request]);
  const data = useSyncExternalStore(subscribeToCatalog, () => readCatalogResult(key));
  const [failure, setFailure] = useState<{ key: string; revision: number; message: string }>();
  const error = failure?.key === key && failure.revision === revision ? failure.message : '';
  const reload = useRef<() => void>(() => {});

  useEffect(() => {
    if (!request || userId == null) return;
    const controller = new AbortController();
    const url = request;
    let pending = false;
    async function load(force = false) {
      const saved = readCatalogResult(key);
      if (pending || (!force && saved && Date.now() - saved.savedAt < resultLifetime)) return;
      pending = true;
      setFailure(undefined);
      try {
        const next = await spring<Resultado>(url, { signal: controller.signal });
        if (!controller.signal.aborted) saveCatalogResult(key, next, revision);
      } catch (cause) {
        if (!controller.signal.aborted) setFailure({ key, revision, message: errorMessage(cause) });
      } finally {
        pending = false;
      }
    }
    const focus = () => { void load(); };
    reload.current = () => { void load(true); };
    focus();
    window.addEventListener('focus', focus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', focus);
      reload.current = () => {};
    };
  }, [key, request, revision, userId]);

  return { data, error, reload: () => reload.current() };
}

interface Props {
  id: string;
  titulo: string;
  request: (page: number) => string;
  href: (page: number, grid: boolean) => string;
  grid: boolean;
  page: number;
  pageSize: number;
  onPreview: (id: string, items?: Pet[]) => void;
}

export default function CatalogoResultados({ id, titulo, request, href, grid, page, pageSize, onPreview }: Props) {
  const [selection, setSelection] = useState<number>();
  const preview = useResultados(request(1));
  const otherPage = useResultados(grid && page > 1 ? request(page) : null);
  const result = grid && page > 1 ? otherPage : preview;
  const initialItems = preview?.data?.items;
  const selected = initialItems?.find(pet => pet.id === selection);
  const featured = selected ?? (selection == null
    ? initialItems?.find(pet => pet.estado === 'Disponible') ?? initialItems?.[0]
    : initialItems?.[0]);

  useEffect(() => {
    if (preview?.data) setSelection(featured?.id);
  }, [featured?.id, preview?.data]);
  useEffect(() => {
    onPreview(id, initialItems);
    return () => onPreview(id);
  }, [id, initialItems, onPreview]);

  const busy = !result.data && !result.error;
  const total = result?.data?.total ?? 0;
  const items = result?.data?.items ?? [];
  const focusResults = { focusResults: true };

  return (
    <section className="catalog-results catalog-results--species" id={id}
      aria-label={`Resultados de ${titulo.toLowerCase()}`} aria-busy={busy} tabIndex={-1}>
      <div className="catalog-results__top">
        <h2>{titulo}</h2>
        <p role="status">
          {busy ? 'Buscando compañeros…' : !result.data ? 'Resultados no disponibles'
            : total === 1 ? '1 mascota encontrada' : `${total} mascotas encontradas`}
        </p>
      </div>
      <Feedback error={result?.error} />
      {result.error && (
        <button type="button" onClick={result.reload}>Reintentar</button>
      )}
      {busy ? (
        <div className="catalog-loading" role="status">Cargando mascotas…</div>
      ) : result.data && (
        <>
          {grid && (
            <Link className="catalog-featured__all" to={href(1, false)} state={focusResults}>
              Volver a destacados
            </Link>
          )}
          {items.length === 0 ? (
            <div className="workspace-empty">
              <span aria-hidden="true">⌕</span>
              <h3>Sigamos buscando</h3>
              <p>No hay coincidencias. Prueba otros filtros.</p>
            </div>
          ) : grid ? (
            <div className="pet-card-grid">{items.map(pet => <PetCard key={pet.id} pet={pet} />)}</div>
          ) : featured && (
            <CatalogoDestacado
              mascotas={items}
              seleccionada={featured}
              elegir={setSelection}
              verTodos={href(1, true)}
              browseId={`${id}-carrusel`}
            />
          )}
          {grid && (
            <nav className="catalog-pagination" aria-label={`Páginas de ${titulo.toLowerCase()}`}>
              {page === 1
                ? <button className="secondary" disabled>Anterior</button>
                : <Link className="button secondary" to={href(page - 1, true)} state={focusResults}>Anterior</Link>}
              <span>Página {page} de {Math.max(1, Math.ceil(total / pageSize))}</span>
              {page * pageSize >= total
                ? <button className="secondary" disabled>Siguiente</button>
                : <Link className="button secondary" to={href(page + 1, true)} state={focusResults}>Siguiente</Link>}
              <button className="catalog-refresh secondary" type="button"
                onClick={result.reload}>Actualizar</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
