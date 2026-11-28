import { createContext, useEffect, useState } from 'react';
import { django } from './http';

export const MensajesNoLeidosContext = createContext<number | null>(null);

export function useMensajesNoLeidos(cuenta: string | null) {
  const [resultado, setResultado] = useState<{ cuenta: string; total: number } | null>(null);

  useEffect(() => {
    if (!cuenta) return;
    const controller = new AbortController();
    let pendiente = false;

    async function actualizar() {
      if (!cuenta || pendiente || document.hidden) return;
      pendiente = true;
      try {
        const datos = await django<{ no_leidos: number }>('/api/mensajeria/conversaciones/no-leidos/', {
          signal: controller.signal,
        });
        if (!controller.signal.aborted && Number.isInteger(datos.no_leidos) && datos.no_leidos >= 0) {
          setResultado(previous => previous?.cuenta === cuenta && previous.total === datos.no_leidos
            ? previous : { cuenta, total: datos.no_leidos });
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
  }, [cuenta]);

  return resultado?.cuenta === cuenta ? resultado.total : null;
}
