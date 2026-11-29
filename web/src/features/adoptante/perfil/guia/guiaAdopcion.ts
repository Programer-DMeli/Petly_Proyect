import { useOutletContext } from 'react-router-dom';
import type { PetlyIconName } from '../../../../components/PetlyIcon';

export const guidePath = '/adoptante/mi-perfil';
export const steps = [
  { id: 'cuestionario', label: 'Mi cuestionario', icon: 'clipboard' },
  { id: 'verificacion-identidad', label: 'Verificación de identidad', icon: 'identity' },
  { id: 'autorizaciones', label: 'Autorizaciones', icon: 'shield' },
  { id: 'disponibilidad', label: 'Disponibilidad', icon: 'calendar' },
  { id: 'preferencias-notificacion', label: 'Notificaciones', icon: 'bell' },
  { id: 'privacidad', label: 'Privacidad y datos', icon: 'lock' },
] as const satisfies readonly { id: string; label: string; icon: PetlyIconName }[];

export type Step = typeof steps[number]['id'];
export type Confirmation = Extract<Step, 'autorizaciones' | 'privacidad'>;
export type StepStatus = 'pending' | 'review' | 'attention' | 'saved' | 'complete';
export const confirmationsPath = '/api/acceso/guia-adopcion/';

export interface GuideIdentity {
  estado: string;
  fecha_emision: string | null;
  codigo_ubigeo: string | null;
}

export function identityStatus(identity?: GuideIdentity | null): StepStatus {
  if (identity?.estado === 'VERIFICADO' || identity?.estado === 'APROBADO_MANUAL') return 'complete';
  if (identity?.fecha_emision && identity.codigo_ubigeo) return 'saved';
  if (identity?.estado === 'PENDIENTE_REVISION') return 'review';
  if (identity?.estado === 'RECHAZADO_MANUAL') return 'attention';
  return 'pending';
}

export const isStepComplete = (status?: StepStatus) => status === 'complete' || status === 'saved';

export interface GuideContext {
  statuses: Partial<Record<Step, StepStatus>>;
  updateStep: (step: Step, status: StepStatus, options?: { celebrateSaved: boolean }) => void;
}

export const useGuide = () => useOutletContext<GuideContext>();
