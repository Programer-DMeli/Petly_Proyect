import { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { django } from './http';

export const MensajesNoLeidosContext = createContext<number | null>(null);
export const ConfirmarMensajesNoLeidosContext = createContext<(total: number) => void>(() => {});

export function useMensajesNoLeidos(cuenta: string | null) {
  const [resultado, setResultado] = useState<{ cuenta: string; total: number } | null>(null);
  const cuentaActual = useRef(cuenta);
  const revision = useRef(0);
  useLayoutEffect(() => { cuentaActual.current = cuenta; }, [cuenta]);

  const confirmar = useCallback((total: number) => {
    if (!cuenta || cuentaActual.current !== cuenta || !Number.isSafeInteger(total) || total < 0) return;
    revision.current++;
    setResultado(previous => previous?.cuenta === cuenta && previous.total === total
      ? previous : { cuenta, total });
  }, [cuenta]);

  useEffect(() => {
    if (!cuenta) return;
    const controller = new AbortController();
    let pendiente = false;

    async function actualizar() {
      if (!cuenta || pendiente || document.hidden) return;
      pendiente = true;
      const revisionConsultada = revision.current;
      try {
        const datos = await django<{ no_leidos: number }>('/api/mensajeria/conversaciones/no-leidos/', {
          signal: controller.signal,
        });
        if (!controller.signal.aborted && revisionConsultada === revision.current) {
          confirmar(datos.no_leidos);
        }
      } catch {
        // Conserva el conteo de la misma cuenta si se interrumpe la conexión.
      } finally {
        pendiente = false;
      }
    }

    const consultar = () => { void actualizar(); };
    consultar();
    const timer = window.setInterval(consultar, 5000);
    document.addEventListener('visibilitychange', consultar);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', consultar);
    };
  }, [cuenta, confirmar]);

  return { total: resultado?.cuenta === cuenta ? resultado.total : null, confirmar };
}
