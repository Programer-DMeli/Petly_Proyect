import {
  Bell, CalendarDays, CircleAlert, CircleCheck, CircleX, Clock, FileCheck2,
  FileClock, FilePlus2, FileSignature, FileText, HeartHandshake, House,
  Megaphone, PawPrint, QrCode, SearchCheck, Send, Stethoscope,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// Valores emitidos por SolicitudEvento y la bandeja de compatibilidad.
const iconos: Record<string, LucideIcon> = {
  NUEVA_MASCOTA: PawPrint,
  NUEVA_COINCIDENCIA: PawPrint,
  NUEVO_EVENTO_ADOPCION: CalendarDays,
  PUBLICACION_LISTA: Megaphone,
  ALTA_ALBERGUE_RECIBIDA: House,
  ALTA_ALBERGUE_APROBADA: House,
  REGISTRO_HISTORICO: FileText,
  SOLICITUD_CREADA: FilePlus2,
  OBSERVADA: SearchCheck,
  APROBADA: CircleCheck,
  VETERINARIA_APTA: Stethoscope,
  VETERINARIA_OBSERVADA: Stethoscope,
  VETERINARIA_RECHAZADA: Stethoscope,
  RECOJO_PROGRAMADO: CalendarDays,
  RECHAZADA: CircleX,
  CANCELADA: CircleX,
  CONTRATO_GENERADO: FileText,
  CONTRATO_ENVIADO: Send,
  CONTRATO_FIRMADO: FileSignature,
  CODIGO_FIRMA: QrCode,
  CONTRATO_RECHAZADO: CircleX,
  CONTRATO_EXPIRADO: FileClock,
  ENTREGADA: PawPrint,
  SEGUIMIENTO_PROGRAMADO: HeartHandshake,
  RECORDATORIO_REPORTE: Clock,
  REPORTE_1_DIA: Clock,
  INCUMPLIMIENTO_REPORTE: CircleAlert,
  COMPATIBILIDAD: FileCheck2,
};

export default function IconoNotificacion({ tipo }: { tipo: string }) {
  const Icono = Object.hasOwn(iconos, tipo) ? iconos[tipo] : Bell;
  return <span className="workspace-notifications__icon" aria-hidden="true"><Icono size={24} strokeWidth={1.8} /></span>;
}
