import { fetchSpringFile, json, spring } from './http';

export type EstadoOperacionPrivacidad =
  | 'PENDIENTE_DJANGO'
  | 'PENDIENTE_ARCHIVOS'
  | 'COMPLETADA'
  | 'ERROR';

export interface OperacionPrivacidad {
  operacion_id: string;
  tipo: 'EXPORTACION' | 'BAJA';
  estado: EstadoOperacionPrivacidad;
  creado_en?: string;
  actualizado_en?: string;
  completado_en?: string | null;
  mensaje?: string;
  retenciones: string[];
}

export function crearIdOperacion() {
  return crypto.randomUUID();
}

export function solicitarBaja(operacionId: string) {
  return spring<OperacionPrivacidad>('/api/privacidad/baja', {
    method: 'POST',
    body: json({ operacionId, confirmar: true }),
  });
}

export function consultarOperacion(operacionId: string) {
  return spring<OperacionPrivacidad>(`/api/privacidad/operaciones/${encodeURIComponent(operacionId)}`);
}

export async function descargarPdf(operacionId: string) {
  const response = await fetchSpringFile('/api/privacidad/exportacion/pdf', {
    method: 'POST',
    body: json({ operacionId }),
  });
  if (response.headers.get('Content-Type')?.split(';')[0] !== 'application/pdf') {
    throw new Error('El servicio devolvió un archivo PDF inválido.');
  }
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `petly-datos-${new Date().toISOString().slice(0, 10)}.pdf`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
