import type { DatosInstitucion } from './datosInstitucion';

export const rutaAltaAlbergue = '/adoptante/registro-albergue';
export const rutaRevisionAlta = '/administracion/albergues/solicitudes-alta';
export const rutaFotoAlta = (id: number) => `/api/albergues/solicitudes-alta/${id}/foto/`;

export const etiquetasAlta = {
  PENDIENTE: 'Pendiente de revisión',
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
} as const;

export type SolicitudAlta = {
  id: number;
  correo: string;
  datos: Partial<DatosInstitucion>;
  estado: keyof typeof etiquetasAlta;
  motivo: string;
  albergue_id: number | null;
  revisada_en: string | null;
  actualizado_en: string;
  tiene_foto?: boolean;
};
