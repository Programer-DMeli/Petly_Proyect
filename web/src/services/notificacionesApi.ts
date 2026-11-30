import { django, spring } from './http';
import type {
  AvisoAdoptante,
  AlertaCompatibilidadAlbergue,
  AvisosLeidosResponse,
  BandejaCompatibilidadAlbergue,
  BandejaAvisosAdoptante,
  PreferenciasNotificacion,
} from './types';

export const INTERVALO_AVISOS_MS = 5000;

export type CriteriosAviso = {
  activo: boolean;
  especie: string;
  tamanio: string;
  temperamento: string;
  edad_min_meses: number | null;
  edad_max_meses: number | null;
};

const criteriosPath = '/api/acceso/notificaciones/criterios/';

export function getCriteriosAviso() {
  return django<CriteriosAviso>(criteriosPath);
}

export function guardarCriteriosAviso(criterios: CriteriosAviso) {
  return django<CriteriosAviso>(criteriosPath, {
    method: 'PUT',
    body: JSON.stringify(criterios),
  });
}

export function getAvisos({ page = 1, signal }: { page?: number; signal?: AbortSignal } = {}) {
  const query = page === 1 ? '' : `?page=${page}`;
  return django<BandejaAvisosAdoptante>(`/api/acceso/notificaciones/${query}`, { signal });
}

export function marcarAvisoComoLeido(id: number) {
  return django<AvisoAdoptante>(`/api/acceso/notificaciones/${id}/leer/`, { method: 'POST' });
}

export function marcarTodosLosAvisosComoLeidos() {
  return django<AvisosLeidosResponse>('/api/acceso/notificaciones/leer-todas/', { method: 'POST' });
}

export function getAlertasCompatibilidadAlbergue() {
  return spring<BandejaCompatibilidadAlbergue>('/api/albergue/alertas-compatibilidad');
}

export function marcarAlertaCompatibilidadComoLeida(id: number) {
  return spring<AlertaCompatibilidadAlbergue>(`/api/albergue/alertas-compatibilidad/${id}/leer`, {
    method: 'POST',
  });
}

export function marcarTodasLasAlertasCompatibilidadComoLeidas() {
  return spring<AvisosLeidosResponse>('/api/albergue/alertas-compatibilidad/leer-todas', { method: 'POST' });
}

export function getPreferenciasNotificacion(signal?: AbortSignal) {
  return spring<PreferenciasNotificacion>('/api/notificaciones/preferencias', { signal });
}

export function guardarPreferenciasNotificacion({ email, whatsapp, push }: PreferenciasNotificacion) {
  return spring<PreferenciasNotificacion>('/api/notificaciones/preferencias', {
    method: 'PUT',
    body: JSON.stringify({ email, whatsapp, push }),
  });
}
