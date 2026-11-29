import { useCallback, useEffect, useRef, useState } from 'react';
import { django, spring } from '../../../../services/http';
import { getPreferenciasNotificacion } from '../../../../services/notificacionesApi';
import { confirmationsPath, identityStatus, isStepComplete, type Confirmation, type GuideContext, type GuideIdentity, type Step } from './guiaAdopcion';

type Statuses = GuideContext['statuses'];
const identityStep = 'verificacion-identidad';

export function useGuideProgress() {
  const [statuses, setStatuses] = useState<Statuses>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [celebration, setCelebration] = useState<{ step: Step; id: number } | null>(null);
  const current = useRef<Statuses>({});
  const revisions = useRef<Partial<Record<Step, number>>>({});
  const sequence = useRef(0);
  const request = useRef<AbortController | null>(null);

  const updateStep = useCallback<GuideContext['updateStep']>((step, status, options) => {
    revisions.current[step] = (revisions.current[step] ?? 0) + 1;
    if (isStepComplete(status) && (!isStepComplete(current.current[step]) || (status === 'saved' && options?.celebrateSaved))) {
      setCelebration({ step, id: ++sequence.current });
    }
    current.current = { ...current.current, [step]: status };
    setStatuses(current.current);
  }, []);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const before = { ...revisions.current };
    setLoading(true);
    setLoadError(false);
    const results = await Promise.allSettled([
      spring<{ finalizado: boolean }>('/api/perfil', { signal }).then<Statuses>(
        data => ({ cuestionario: data.finalizado ? 'complete' : 'pending' })),
      django<GuideIdentity[] | { results: GuideIdentity[] }>('/api/acceso/verificaciones-kyc/', { signal }).then<Statuses>(
        data => ({ 'verificacion-identidad': identityStatus((Array.isArray(data) ? data : data.results)[0]) })),
      django<{ confirmados: Confirmation[] }>(confirmationsPath, { signal }).then<Statuses>(
        data => ({
          autorizaciones: data.confirmados.includes('autorizaciones') ? 'complete' : 'pending',
          privacidad: data.confirmados.includes('privacidad') ? 'complete' : 'pending',
        })),
      spring<unknown[]>('/api/perfil/disponibilidad', { signal }).then<Statuses>(
        data => ({ disponibilidad: data.length ? 'complete' : 'pending' })),
      getPreferenciasNotificacion(signal).then<Statuses>(
        data => ({ 'preferencias-notificacion': data.configuradas ? 'complete' : 'pending' })),
    ]);
    if (signal.aborted) return;
    const next = { ...current.current };
    for (const result of results) {
      if (result.status === 'rejected') continue;
      for (const step of Object.keys(result.value) as Step[]) {
        if (before[step] === revisions.current[step]) next[step] = result.value[step];
      }
    }
    const previousIdentity = current.current[identityStep];
    if (previousIdentity && !isStepComplete(previousIdentity) && next[identityStep] === 'complete') {
      setCelebration({ step: identityStep, id: ++sequence.current });
    }
    current.current = next;
    setStatuses(next);
    setLoading(false);
    setLoadError(results.some(result => result.status === 'rejected'));
  }, []);

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  const dismissCelebration = useCallback(() => setCelebration(null), []);

  return { statuses, updateStep, celebration, dismissCelebration, loading, loadError, load };
}
