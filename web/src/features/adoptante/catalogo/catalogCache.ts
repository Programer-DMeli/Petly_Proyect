import { getSession, subscribe } from '../../../services/session';
import type { Pet } from '../../../services/types';

type CatalogResult = { items: Pet[]; total: number };
type CatalogEntry = CatalogResult & { savedAt: number };

const entries = new Map<string, CatalogEntry>();
const listeners = new Set<() => void>();
let revision = 0;
let owner = getSession()?.identity.id;
export let lastCatalogQuery = '';

export function rememberCatalogQuery(query: string) {
  lastCatalogQuery = query;
}

function notify() {
  listeners.forEach(listener => listener());
}

export function invalidateCatalogResults() {
  revision++;
  entries.clear();
  notify();
}

subscribe(() => {
  const nextOwner = getSession()?.identity.id;
  if (owner === nextOwner) return;
  owner = nextOwner;
  lastCatalogQuery = '';
  invalidateCatalogResults();
});

export function subscribeToCatalog(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const catalogRevision = () => revision;
export const readCatalogResult = (key: string) => entries.get(key);

export function saveCatalogResult(key: string, result: CatalogResult, requestedRevision: number) {
  if (requestedRevision !== revision) return;
  entries.delete(key);
  entries.set(key, { ...result, savedAt: Date.now() });
  if (entries.size > 30) {
    const oldest = entries.keys().next().value;
    if (oldest !== undefined) entries.delete(oldest);
  }
  notify();
}
