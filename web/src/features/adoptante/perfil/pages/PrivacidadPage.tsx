import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { clearSessionLocally } from '../../../../services/session';
import { errorMessage } from '../../../../services/http';
import {
  consultarOperacion,
  crearIdOperacion,
  descargarPdf,
  solicitarBaja,
  type OperacionPrivacidad,
} from '../../../../services/privacidadApi';
import './privacidad.css';
import ConfirmarPasoGuia from '../guia/ConfirmarPasoGuia';
import { useDialogFocus } from '../../../../services/useDialogFocus';

const OPERACION_PENDIENTE = 'petly.privacidad.baja';

export default function PrivacidadPage() {
  const navigate = useNavigate();
  const [operacionId, setOperacionId] = useState(() => sessionStorage.getItem(OPERACION_PENDIENTE) ?? '');
  const [operacion, setOperacion] = useState<OperacionPrivacidad | null>(null);
  const [confirmarBaja, setConfirmarBaja] = useState(false);
  const [entendido, setEntendido] = useState(false);
  const [busy, setBusy] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const descargaEnCurso = useRef(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useDialogFocus(confirmarBaja, () => {
    if (!busy) setConfirmarBaja(false);
  });

  useEffect(() => {
    if (!operacionId) return;
    let activo = true;
    consultarOperacion(operacionId)
      .then(resultado => {
        if (!activo) return;
        setOperacion(resultado);
        if (resultado.estado === 'COMPLETADA' || resultado.estado === 'PENDIENTE_ARCHIVOS') {
          finalizarEnlace(resultado);
        }
      })
      .catch(e => {
        if (activo) setError(errorMessage(e));
      });
    return () => { activo = false; };
  // Only restore a saved request when the page first opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function finalizarEnlace(resultado: OperacionPrivacidad) {
    sessionStorage.removeItem(OPERACION_PENDIENTE);
    void navigate('/cuenta-eliminada', {
      replace: true,
      state: { estado: resultado.estado, retenciones: resultado.retenciones ?? [] },
    });
    clearSessionLocally();
  }

  async function descargar() {
    if (busy || descargaEnCurso.current) return;
    descargaEnCurso.current = true;
    setDescargando(true);
    setError('');
    setSuccess('');
    try {
      await descargarPdf(crearIdOperacion());
      setSuccess('La descarga del PDF comenzó. Guarda el archivo en un lugar seguro.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      descargaEnCurso.current = false;
      setDescargando(false);
    }
  }

  async function enviarBaja() {
    const id = operacionId || crearIdOperacion();
    setOperacionId(id);
    sessionStorage.setItem(OPERACION_PENDIENTE, id);
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const resultado = await solicitarBaja(id);
      setOperacion(resultado);
      setConfirmarBaja(false);
      setEntendido(false);
      if (resultado.estado === 'COMPLETADA' || resultado.estado === 'PENDIENTE_ARCHIVOS') {
        finalizarEnlace(resultado);
      } else {
        setSuccess('La solicitud está registrada. Puedes volver a intentar la coordinación desde esta pantalla.');
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function revisarEstado() {
    if (!operacionId) return;
    setBusy(true);
    setError('');
    try {
      const resultado = await consultarOperacion(operacionId);
      setOperacion(resultado);
      if (resultado.estado === 'COMPLETADA' || resultado.estado === 'PENDIENTE_ARCHIVOS') {
        finalizarEnlace(resultado);
      } else {
        setSuccess('La baja todavía espera coordinación con el servicio de datos.');
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="privacy-page" aria-labelledby="privacy-title">
      <header className="privacy-page__header">
        <p className="eyebrow">Tu cuenta</p>
        <h1 id="privacy-title" className="adoption-guide__form-title"><PetlyIcon name="lock" />Privacidad y datos personales</h1>
        <p>Descarga una copia de tu información o solicita la baja de tu cuenta.</p>
      </header>

      <Feedback error={error} success={success} />

      <section className="card privacy-page__section privacy-page__export" aria-labelledby="privacy-export-title">
        <div>
          <h2 id="privacy-export-title"><PetlyIcon name="file" /> Descargar mis datos</h2>
          <p>Obtén una copia de tus datos organizada por secciones.</p>
        </div>
        <button type="button" aria-busy={descargando} disabled={busy || descargando} onClick={() => void descargar()}>
          {descargando ? 'Preparando PDF…' : 'Descargar PDF'}
        </button>
      </section>

      <section className="card privacy-page__section privacy-page__section--danger" aria-labelledby="privacy-delete-title">
        <div>
          <h2 id="privacy-delete-title">Solicitar la baja de mi cuenta</h2>
          <p>Se anonimizarán tus datos personales y se eliminarán tus archivos privados. Esta acción no se puede deshacer.</p>
          <p className="muted">Algunos contratos y registros de auditoría pueden conservarse para mantener el historial. El resultado te indicará cuáles.</p>
        </div>
        {operacion?.estado === 'PENDIENTE_DJANGO' ? (
          <div className="privacy-page__pending" role="status">
            <p>La solicitud está pendiente de coordinación con el servicio de datos.</p>
            <div className="privacy-page__actions">
              <button type="button" disabled={busy} onClick={() => void enviarBaja()}>
                {busy ? 'Reintentando…' : 'Reintentar coordinación'}
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={() => void revisarEstado()}>
                Consultar estado
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="danger" disabled={busy || descargando} onClick={() => setConfirmarBaja(true)}>
            Solicitar baja permanente
          </button>
        )}
        {operacion?.mensaje && <p className="privacy-page__status">{operacion.mensaje}</p>}
      </section>

      <ConfirmarPasoGuia step="privacidad" label="Confirmar que revisé mis opciones" />

      {confirmarBaja && (
        <div className="privacy-page__backdrop">
          <section className="card privacy-page__dialog" role="dialog" aria-modal="true"
            aria-labelledby="privacy-confirm-title" aria-describedby="privacy-confirm-description">
            <p className="eyebrow">Confirmación</p>
            <h2 id="privacy-confirm-title">¿Solicitar la baja definitiva?</h2>
            <p id="privacy-confirm-description">
              Se borrarán o anonimizarán los datos personales que Petly administra. Las referencias necesarias para conservar el historial de adopción pueden mantenerse.
            </p>
            <label className="privacy-page__check">
              <input type="checkbox" checked={entendido} onChange={event => setEntendido(event.target.checked)} />
              Entiendo que no podré recuperar mi cuenta después de completar la baja.
            </label>
            <div className="privacy-page__actions">
              <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmarBaja(false)}>
                Cancelar
              </button>
              <button type="button" className="danger" disabled={busy || !entendido} onClick={() => void enviarBaja()}>
                {busy ? 'Enviando solicitud…' : 'Confirmar baja'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
