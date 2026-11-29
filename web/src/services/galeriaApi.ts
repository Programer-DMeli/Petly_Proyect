import { django } from './http';
import type { Page } from './types';

export const categoriasGaleria = {
  ADOPCION: 'Adopción',
  EVENTOS: 'Eventos',
  MOTIVACION: 'Motivación',
  EDUCACION: 'Educación',
} as const;

export type ImagenGaleria = {
  id: number;
  pedido_id: number | null;
  titulo: string;
  categoria: keyof typeof categoriasGaleria;
  mascota_nombre: string;
  evento_titulo: string;
  lista_en: string;
  guardada_en: string;
  png_url: string;
  desactualizada: boolean;
};

export const listarGaleria = (filtros: URLSearchParams, signal: AbortSignal) =>
  django<Page<ImagenGaleria>>(`/api/mascotas/galeria/?${filtros}`, { signal, cache: 'no-store' });

export const guardarImagenGaleria = (pedido: number) =>
  django<ImagenGaleria>(`/api/mascotas/afiches/${pedido}/galeria/`, { method: 'POST' });

export const quitarImagenGaleria = (imagen: number) =>
  django<void>(`/api/mascotas/galeria/${imagen}/`, { method: 'DELETE' });
