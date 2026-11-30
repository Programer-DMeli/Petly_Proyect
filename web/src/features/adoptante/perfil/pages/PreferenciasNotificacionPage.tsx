import { useEffect, useState, type FormEvent } from 'react';
import PetlyIcon from '../../../../components/PetlyIcon';
import Feedback from '../../../../components/Feedback';
import { errorMessage } from '../../../../services/http';
import {
  getPreferenciasNotificacion,
  guardarPreferenciasNotificacion,
} from '../../../../services/notificacionesApi';
import type { PreferenciasNotificacion } from '../../../../services/types';
import CriteriosAvisoMascotas from './CriteriosAvisoMascotas';
import { useGuide, useGuideDirty } from '../guia/guiaAdopcion';
import './preferencias-notificacion.css';

const canales = [
  { clave: 'email', etiqueta: 'Correo electrónico' },
  { clave: 'whatsapp', etiqueta: 'WhatsApp' },
  { clave: 'push', etiqueta: 'Notificaciones push' },
] as const;

export default function PreferenciasNotificacionPage() {
  const { updateStep } = useGuide();
  const [preferencias, setPreferencias] = useState<PreferenciasNotificacion | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dirty, setDirty] = useState(false);
  useGuideDirty(dirty);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let activo = true;
    getPreferenciasNotificacion()
      .then(data => {
        if (activo) setPreferencias(data);
      })
      .catch(e => {
        if (activo) setError(errorMessage(e));
      });
    return () => {
      activo = false;
    };
  }, []);

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preferencias) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      setPreferencias(await guardarPreferenciasNotificacion(preferencias));
      setDirty(false);
      updateStep('preferencias-notificacion', 'complete');
      setSuccess('Preferencias guardadas.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="notification-settings" aria-labelledby="notification-settings-title">
      <header className="notification-settings__intro">
        <h1 id="notification-settings-title" className="adoption-guide__form-title"><PetlyIcon name="bell" />Preferencias de notificación</h1>
        <p>Elige qué avisos quieres recibir y por dónde.</p>
      </header>
      <CriteriosAvisoMascotas />
      <section className="notification-settings__panel" aria-labelledby="notification-channels">
        <h2 id="notification-channels">Canales de notificación</h2>
        <p>Elige por qué canales quieres recibir alertas de adopción y seguimiento.</p>
        <Feedback error={error} success={success} />
        {!preferencias && !error ? (
          <p role="status">Cargando preferencias…</p>
        ) : preferencias && (
          <form onSubmit={event => void guardar(event)}>
            <fieldset disabled={busy}>
              <div className="notification-settings__channels">
                {canales.map(({ clave, etiqueta }) => (
                  <label className="notification-settings__choice" key={clave}>
                    <span>{etiqueta}</span>
                    <input
                      type="checkbox"
                      checked={preferencias[clave]}
                      onChange={e => {
                        setDirty(true);
                        setPreferencias({ ...preferencias, [clave]: e.target.checked });
                      }}
                    />
                  </label>
                ))}
              </div>
              <button type="submit">Guardar preferencias</button>
            </fieldset>
          </form>
        )}
      </section>
    </section>
  );
}
