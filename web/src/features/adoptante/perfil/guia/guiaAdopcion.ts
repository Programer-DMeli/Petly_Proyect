import { useId, useLayoutEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { PetlyIconName } from '../../../../components/PetlyIcon';

export const guidePath = '/adoptante/mi-perfil';
export const steps = [
  { id: 'cuestionario', label: 'Mi cuestionario', icon: 'clipboard' },
  { id: 'verificacion-identidad', label: 'Verificación de identidad', icon: 'identity' },
  { id: 'autorizaciones', label: 'Autorizaciones', icon: 'shield', optional: true },
  { id: 'disponibilidad', label: 'Disponibilidad', icon: 'calendar' },
  { id: 'preferencias-notificacion', label: 'Notificaciones', icon: 'bell', optional: true },
  { id: 'privacidad', label: 'Privacidad y datos', icon: 'lock' },
] as const satisfies readonly { id: string; label: string; icon: PetlyIconName; optional?: boolean }[];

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
  if (identity?.estado === 'PENDIENTE_REVISION') return 'review';
  if (identity?.estado === 'RECHAZADO_MANUAL') return 'attention';
  if (identity?.fecha_emision && identity.codigo_ubigeo) return 'saved';
  return 'pending';
}

export const isStepComplete = (status?: StepStatus) => status === 'complete';

export interface GuideContext {
  markDirty: (id: string, dirty: boolean) => void;
  statuses: Partial<Record<Step, StepStatus>>;
  updateStep: (step: Step, status: StepStatus) => void;
}

export const useGuide = () => useOutletContext<GuideContext>();

export function useGuideDirty(dirty: boolean) {
  const { markDirty } = useGuide();
  const id = useId();
  useLayoutEffect(() => {
    markDirty(id, dirty);
    return () => markDirty(id, false);
  }, [dirty, id, markDirty]);
}
