import { ApiError, django, spring } from '../../../services/http';
import type { Pet } from '../../../services/types';

interface AlbergueActivo { id: number; nombre: string }

export interface PerfilPublicoAlbergue extends AlbergueActivo {
  descripcion: string;
  direccion: string;
  foto_url?: string;
  foto_perfil_url?: string | null;
}

interface Resenas { promedio: number; total: number }

export interface TarjetaAlbergue {
  perfil: PerfilPublicoAlbergue;
  disponibles: number | null;
  resenas: Resenas | null;
}

const instituciones = ['patitas y sonrisas', 'refugio miscorazones'];

export function perfilPublico(id: number, signal: AbortSignal) {
  return django<PerfilPublicoAlbergue>(`/api/albergues/${id}/publico/`, { signal });
}

export function consultaMascotas(id: number, params: URLSearchParams) {
  return `/api/catalogo/albergues/${id}/mascotas?${params.toString()}`;
}

export async function alberguesDelSelector(signal: AbortSignal) {
  const activos = await spring<AlbergueActivo[]>('/api/catalogo/albergues', { signal });
  const elegidos = instituciones.flatMap(nombre => {
    const albergue = activos.find(item => item.nombre.toLocaleLowerCase('es-PE').trim() === nombre);
    return albergue ? [albergue] : [];
  });
  return Promise.all(elegidos.map(async ({ id }): Promise<TarjetaAlbergue | null> => {
    const [perfil, catalogo, resenas] = await Promise.allSettled([
      perfilPublico(id, signal),
      spring<{ items: Pet[]; total: number }>(
        consultaMascotas(id, new URLSearchParams({ pageSize: '1' })), { signal },
      ),
      spring<Resenas>(`/api/albergues/${id}/resenas`, { signal }),
    ]);
    if (perfil.status === 'rejected') {
      const error: unknown = perfil.reason;
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
    return {
      perfil: perfil.value,
      disponibles: catalogo.status === 'fulfilled' &&
        catalogo.value.items.every(pet => pet.albergueId === id && pet.estado === 'Disponible')
        ? catalogo.value.total : null,
      resenas: resenas.status === 'fulfilled' ? resenas.value : null,
    };
  })).then(tarjetas => tarjetas.filter(tarjeta => tarjeta !== null));
}
