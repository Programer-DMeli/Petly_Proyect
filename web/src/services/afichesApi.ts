import { django, fetchDjangoFile, json } from './http';
import type { Page } from './types';

export type DatosAfiche = { nombre: string; telefono: string; email: string };
export type PedidoAfiche = {
  id: number;
  mascota: number;
  estado: 'PENDIENTE' | 'RESERVADO' | 'COMPLETADO' | 'FALLIDO';
  datos_afiche: Partial<DatosAfiche>;
  foto_url: string;
  fondo_url: string | null;
  error_codigo: string;
};

export function contactoAfiche(shelter: DatosAfiche) {
  const telefono = shelter.telefono.trim();
  const email = shelter.email.trim();
  const digitos = telefono.replace(/\D/g, '').length;
  return {
    nombre: shelter.nombre.trim(),
    telefono: /^\+?[0-9 ().-]+$/.test(telefono) && digitos >= 7 && digitos <= 15 ? telefono : '',
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
  };
}

export const crearAfiche = (mascota: number) =>
  django<PedidoAfiche>(`/api/mascotas/${mascota}/afiches/`, { method: 'POST' });
export const consultarAfiche = (pedido: number, signal: AbortSignal) =>
  django<PedidoAfiche>(`/api/mascotas/afiches/${pedido}/`, { signal, cache: 'no-store' });
export const cargarFondo = async (ruta: string, signal: AbortSignal) =>
  (await fetchDjangoFile(ruta, { signal })).blob();

export type Publicacion = Omit<PedidoAfiche, 'mascota' | 'foto_url'> & {
  publicacion: true;
  mascota: number | null;
  foto_url: string | null;
  evento: number | null;
  tipo: 'MASCOTA' | 'EVENTO' | 'CAMPANA';
  datos_afiche: Partial<DatosAfiche> & {
    mascota?: { nombre: string };
    evento?: { titulo: string };
    campana?: { titulo: string; categoria: CategoriaPublicacion };
  };
  png_url: string | null;
  galeria_id?: number | null;
  texto_publicacion: Partial<{ titulo: string; texto_redes: string; llamada_accion: string; resumen_afiche: string }>;
  creado_en: string;
  completado_en: string | null;
  desactualizada: boolean;
  necesario_para: string | null;
  generar_desde: string | null;
  generacion_iniciada_en: string | null;
  intentos: number;
  atrasada: boolean;
};

type RespuestaPublicacion = Omit<Publicacion, 'texto_publicacion'> & {
  texto_publicacion?: Publicacion['texto_publicacion'] | null;
};
type AficheAnterior = Pick<PedidoAfiche, 'id' | 'mascota'> & { publicacion: false };

function normalizarPublicacion(pedido: RespuestaPublicacion): Publicacion {
  if (pedido?.publicacion !== true) {
    throw new Error('El servidor devolvió un afiche del flujo anterior. Actualiza Django para usar Preparar Publicaciones.');
  }
  return { ...pedido, texto_publicacion: pedido.texto_publicacion ?? {} };
}

export const crearPublicacion = (mascota: number, necesario_para?: string) =>
  django<RespuestaPublicacion>('/api/mascotas/publicaciones/', {
    method: 'POST', body: json({ mascota, necesario_para }),
  }).then(normalizarPublicacion);

export const listarPublicaciones = (preparados: boolean, pagina: number, signal: AbortSignal) =>
  django<Page<RespuestaPublicacion>>(`/api/mascotas/publicaciones/?preparados=${preparados ? 1 : 0}&page=${pagina}`, {
    signal, cache: 'no-store',
  }).then(pagina => {
    if (!Array.isArray(pagina?.results)) {
      throw new Error('El servidor no devolvió la lista de publicaciones esperada.');
    }
    return { ...pagina, results: pagina.results.map(normalizarPublicacion) };
  });

export const consultarPublicacion = (pedido: number, signal: AbortSignal) =>
  django<RespuestaPublicacion | (PedidoAfiche & { publicacion?: false })>(
    `/api/mascotas/afiches/${pedido}/`,
    { signal, cache: 'no-store' },
  ).then((detalle): Publicacion | AficheAnterior => {
    if (detalle?.publicacion === true) return normalizarPublicacion(detalle);
    if (detalle && Number.isSafeInteger(detalle.id) && Number.isSafeInteger(detalle.mascota)) {
      return { publicacion: false, id: detalle.id, mascota: detalle.mascota };
    }
    throw new Error('El servidor devolvió un encargo con un formato inesperado.');
  });

export const guardarTextoPublicacion = (pedido: number, texto_redes: string) =>
  django<RespuestaPublicacion>(`/api/mascotas/afiches/${pedido}/`, {
    method: 'PATCH', body: json({ texto_redes }),
  }).then(normalizarPublicacion);

export const regenerarPublicacion = (pedido: number, necesario_para?: string) =>
  django<RespuestaPublicacion>(`/api/mascotas/afiches/${pedido}/regenerar/`, {
    method: 'POST', body: json({ necesario_para }),
  }).then(normalizarPublicacion);

export const programarPublicacion = (pedido: number, necesario_para: string | null) =>
  django<RespuestaPublicacion>(`/api/mascotas/afiches/${pedido}/programar/`, {
    method: 'PATCH', body: json({ necesario_para }),
  }).then(normalizarPublicacion);

export type CategoriaPublicacion = 'EDUCATIVA' | 'MOTIVADORA' | 'ADOPCION';
export type BorradorPublicacion = { titulo: string; texto_redes: string; llamada_accion: string; necesario_para: string };
export type IdeaPublicacion = BorradorPublicacion & { id: number; categoria: CategoriaPublicacion };

export const listarIdeas = (pagina: number, signal: AbortSignal) =>
  django<Page<IdeaPublicacion>>(`/api/mascotas/publicaciones/ideas/?page=${pagina}`, { signal, cache: 'no-store' });

export const sugerirIdea = (categoria: CategoriaPublicacion, tema: string) =>
  django<IdeaPublicacion>('/api/mascotas/publicaciones/ideas/', {
    method: 'POST', body: json({ categoria, tema }),
  });

export const aprobarIdea = (id: number, borrador: BorradorPublicacion) =>
  django<RespuestaPublicacion>(`/api/mascotas/publicaciones/ideas/${id}/aprobar/`, {
    method: 'POST', body: json(borrador),
  }).then(normalizarPublicacion);
