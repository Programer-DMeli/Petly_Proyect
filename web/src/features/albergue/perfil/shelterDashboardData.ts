import { useEffect, useState } from 'react';
import { ApiError, django, errorMessage } from '../../../services/http';
import type { Page, Shelter, SolicitudAdopcion } from '../../../services/types';
import type { Seguimiento } from '../../seguimiento/cronogramaDatos';
import type { CasoPublicado } from '../../shared/RevisionCasosExitoPage';

export type DashboardRequest = Pick<
  SolicitudAdopcion,
  'id' | 'mascota_nombre' | 'estado' | 'fecha_solicitud' | 'fecha_recojo_programado'
> & {
  estado_display?: string;
};

export type DashboardCase = {
  id: number;
  fecha_entrega: string | null;
  cronograma: Seguimiento[];
};

export type DashboardEvent = {
  id: number;
  titulo: string;
  inicio: string;
  cancelado: boolean;
};

type Resource<T> =
  { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T };

export function useDashboardResource<T>(read: (signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<Resource<T>>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void read(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setResult({ state: 'ready', data });
      })
      .catch(cause => {
        if (!controller.signal.aborted) setResult({ state: 'error', message: errorMessage(cause) });
      });
    return () => controller.abort();
  }, [read, attempt]);

  return {
    result,
    retry: () => {
      setResult({ state: 'loading' });
      setAttempt(value => value + 1);
    },
  };
}

async function readAll<T>(path: string, signal: AbortSignal) {
  const rows: T[] = [];
  const separator = path.includes('?') ? '&' : '?';
  for (let page = 1; ; page += 1) {
    const data = await django<Page<T> | T[]>(`${path}${separator}page=${page}`, {
      signal,
      cache: 'no-store',
    });
    if (Array.isArray(data)) return [...rows, ...data];
    rows.push(...data.results);
    if (!data.next) return rows;
  }
}

export async function readShelter(signal: AbortSignal) {
  try {
    return await django<Pick<Shelter, 'id' | 'nombre'>>('/api/albergues/mi-perfil/', { signal });
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 404) return null;
    throw cause;
  }
}

export const readRequests = (signal: AbortSignal) =>
  readAll<DashboardRequest>('/api/acceso/solicitudes/?vista=resumen', signal);
export const readCases = (signal: AbortSignal) =>
  readAll<DashboardCase>('/api/contratos/expedientes/', signal);
export const readEvents = (signal: AbortSignal) => readAll<DashboardEvent>('/api/eventos/', signal);

export async function readStories(shelterId: number, signal: AbortSignal) {
  const data = await django<Page<CasoPublicado> | CasoPublicado[]>(
    `/api/contratos/casos-exito/publicados/?albergue_id=${shelterId}`,
    { signal }
  );
  const stories = Array.isArray(data) ? data : data.results;
  return [...stories].sort((a, b) => Number(b.destacado) - Number(a.destacado)).slice(0, 3);
}

const limaDate = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'America/Lima',
});
const limaTime = new Intl.DateTimeFormat('es-PE', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Lima',
});

function asLimaInstant(value: string) {
  return new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}-05:00`);
}

export function limaDay(value: Date | string) {
  const date = typeof value === 'string' ? asLimaInstant(value) : value;
  const parts = limaDate.formatToParts(date);
  return ['year', 'month', 'day']
    .map(type => parts.find(part => part.type === type)?.value)
    .join('-');
}

export function agendaTime(value: string) {
  return limaTime.format(asLimaInstant(value));
}
