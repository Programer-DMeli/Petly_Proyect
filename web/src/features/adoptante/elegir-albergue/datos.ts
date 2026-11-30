import { ApiError, django, spring } from '../../../services/http';
import { consultarResenasAlbergue, type ResumenResenasAlbergue } from '../../../services/resenasAlbergue';

interface AlbergueActivo { id: number; nombre: string }
interface AlbergueConConteos extends AlbergueActivo {
  mascotas_disponibles: number;
  mascotas_en_albergue: number;
}

export interface PerfilPublicoAlbergue extends AlbergueActivo {
  descripcion: string;
  direccion: string;
  foto_url?: string;
  foto_perfil_url?: string | null;
}

export interface TarjetaAlbergue {
  perfil: PerfilPublicoAlbergue;
  disponibles: number | null;
  total: number | null;
  resenas: Pick<ResumenResenasAlbergue, 'promedio' | 'total'> | null;
}

const instituciones = ['patitas y sonrisas', 'refugio miscorazones'];

export function perfilPublico(id: number, signal: AbortSignal) {
  return django<PerfilPublicoAlbergue>(`/api/albergues/${id}/publico/`, { signal });
}

export function consultaMascotas(id: number, params: URLSearchParams) {
  return `/api/catalogo/albergues/${id}/mascotas?${params.toString()}`;
}

export async function alberguesDelSelector(signal: AbortSignal) {
  const activos = await spring<AlbergueConConteos[]>('/api/catalogo/albergues?incluirConteos=true', { signal, cache: 'no-store' });
  const elegidos = instituciones.flatMap(nombre => {
    const albergue = activos.find(item => item.nombre.toLocaleLowerCase('es-PE').trim() === nombre);
    return albergue ? [albergue] : [];
  });
  return Promise.all(elegidos.map(async ({ id, mascotas_disponibles, mascotas_en_albergue }): Promise<TarjetaAlbergue | null> => {
    const [perfil, resenas] = await Promise.allSettled([
      perfilPublico(id, signal),
      consultarResenasAlbergue(id, signal),
    ]);
    if (perfil.status === 'rejected') {
      const error: unknown = perfil.reason;
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
    return {
      perfil: perfil.value,
      disponibles: mascotas_disponibles ?? null,
      total: mascotas_en_albergue ?? null,
      resenas: resenas.status === 'fulfilled' ? resenas.value : null,
    };
  })).then(tarjetas => tarjetas.filter(tarjeta => tarjeta !== null));
}
