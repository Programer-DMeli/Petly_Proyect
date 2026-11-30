import { request, springBase } from './http';

export type TipoResena = 'ADOPCION' | 'DIRECTA';

export type ResumenResenasAlbergue = {
  albergue_id: number;
  promedio: number;
  total: number;
  resenas: {
    id: number;
    tipo?: TipoResena;
    calificacion: number;
    comentario: string;
    respuesta_albergue: string | null;
    creado_en: string;
  }[];
};

export const rutaResenasAlbergue = (id: number) => `/api/albergues/${id}/resenas`;

export function consultarResenasAlbergue(id: number, signal: AbortSignal) {
  return request<ResumenResenasAlbergue>(springBase, rutaResenasAlbergue(id), { signal, cache: 'no-store' }, false);
}
