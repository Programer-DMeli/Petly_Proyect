import { useEffect, useId, useRef, useState } from 'react';
import PetlyIcon from '../../../components/PetlyIcon';
import { django, errorMessage, json } from '../../../services/http';
import { getAvisos } from '../../../services/notificacionesApi';
import type { ContratoAdopcion } from '../../../services/types';
import './firma-contrato.css';

type Props = {
  contrato: ContratoAdopcion;
  role: 'ADOPTANTE' | 'ALBERGUE';
  onChange: (contrato: ContratoAdopcion) => void;
  buttonLabel?: string;
};

async function buscarCodigo(solicitudId: number, version: string | undefined, vence: string, signal: AbortSignal) {
  let page = 1;
  const expiration = Date.parse(vence);
  while (Date.now() < expiration) {
    const bandeja = await getAvisos({ page, signal });
    const aviso = bandeja.results.find(item => item.tipo === 'CODIGO_FIRMA' &&
      item.solicitud_id === solicitudId && item.codigo_firma_version === version &&
      item.codigo_firma_vence_en && Date.parse(item.codigo_firma_vence_en) === expiration &&
      /^[0-9]{6}$/.test(item.codigo_firma ?? ''));
    if (aviso?.codigo_firma) return aviso.codigo_firma;
    if (!bandeja.next) break;
    page += 1;
  }
  return null;
}

function NotificacionFirma({ id, solicitudId, version, vence, onUse }: {
  id: string;
  solicitudId: number;
  version: string | undefined;
  vence: string;
  onUse: (codigo: string) => void;
}) {
  const [aviso, setAviso] = useState<{ codigo?: string; mensaje?: string } | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    const vencido = () => setAviso({ mensaje: 'El código venció. Reenvía el código para continuar.' });
    void buscarCodigo(solicitudId, version, vence, controller.signal)
      .then(codigo => {
        if (controller.signal.aborted) return;
        const restante = Date.parse(vence) - Date.now();
        if (restante <= 0) vencido();
        else if (codigo) {
          setAviso({ codigo });
          timer = window.setTimeout(vencido, restante);
        } else setAviso({ mensaje: 'El aviso aún no está disponible. Vuelve a consultarlo o reenvía el código.' });
      })
      .catch(() => {
        if (!controller.signal.aborted) setAviso({ mensaje: 'No se pudo cargar la notificación. Intenta nuevamente.' });
      });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [solicitudId, version, vence, intento]);

  return <section id={id} className="contract-signature__notice" aria-label="Notificación privada de firma">
    <div aria-live="polite">
      {!aviso && <p>Consultando la notificación…</p>}
      {aviso?.mensaje && <p>{aviso.mensaje}</p>}
      {aviso?.codigo && <p>
        <strong>Código privado para firmar el contrato</strong>
        <code className="workspace-notifications__sign-code">{aviso.codigo}</code>
      </p>}
    </div>
    {aviso?.codigo && <button type="button" className="secondary" onClick={() => {
      if (aviso.codigo && Date.now() < Date.parse(vence)) onUse(aviso.codigo);
    }}>Usar este código</button>}
    {aviso?.mensaje && Date.now() < Date.parse(vence) && <button type="button" className="secondary" onClick={() => {
      setAviso(null);
      setIntento(value => value + 1);
    }}>Volver a consultar</button>}
  </section>;
}

export default function FirmaContratoPanel({ contrato, role, onChange, buttonLabel = 'Revisar y firmar' }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [vence, setVence] = useState<string | null>(null);
  const [verAviso, setVerAviso] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const endpoint = `/api/contratos/${contrato.public_id}/`;
  const miFirma = contrato.firmas?.find(firma => firma.rol === role)?.firmado;
  const todasFirmas = Boolean(contrato.firmas?.every(firma => firma.firmado));

  useEffect(() => {
    if (abierto && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [abierto]);

  async function solicitar(reenviar = false) {
    setOcupado(true); setError('');
    setVerAviso(false);
    try {
      const result = await django<ContratoAdopcion & { expira_en: string }>(`${endpoint}firma/codigo/`, {
        method: 'POST', body: json({ version_hash: contrato.version_hash, reenviar }),
      });
      onChange(result);
      setVence(result.expira_en);
      setCodigo('');
      window.setTimeout(() => input.current?.focus(), 0);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setOcupado(false); }
  }

  function cerrar() {
    dialog.current?.close();
    setAbierto(false);
    setVerAviso(false);
  }

  async function confirmar(event: React.FormEvent) {
    event.preventDefault(); setOcupado(true); setError('');
    try {
      const updated = await django<ContratoAdopcion>(`${endpoint}firma/confirmar/`, {
        method: 'POST', body: json({ version_hash: contrato.version_hash, codigo, acepta }),
      });
      cerrar(); onChange(updated); setCodigo(''); setVence(null);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setOcupado(false); }
  }

  return <section className="contract-signature" aria-label="Firmas del contrato">
    <h4>Firma electrónica con código</h4>
    <p>Versión <code>{contrato.version_hash?.slice(0, 16) || '—'}</code></p>
    <ul>{(contrato.firmas ?? []).map(firma => <li key={firma.rol}>{firma.parte}: {firma.firmado ? 'firmó esta versión' : 'firma pendiente'}</li>)}</ul>
    {!miFirma && contrato.estado !== 'FIRMADO' && <button type="button" className="secondary" onClick={() => { setAbierto(true); setError(''); }}>{buttonLabel}</button>}
    {miFirma && <p role="status">Tu consentimiento quedó registrado para esta versión.</p>}
    {abierto && <dialog ref={dialog} aria-labelledby={`${id}-titulo`} className="contract-signature__dialog" onCancel={event => { event.preventDefault(); cerrar(); }}>
        <header className="contract-signature__heading">
          <h3 id={`${id}-titulo`}>Revisar y firmar contrato</h3>
          <button type="button" className="contract-signature__close" aria-label="Cerrar" onClick={cerrar}>
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <p>Firmas como <strong>{role === 'ADOPTANTE' ? 'adoptante titular' : 'responsable autorizado del albergue'}</strong>.</p>
        <p>Solicitud #{contrato.solicitud_id} · versión <code>{contrato.version_hash}</code></p>
        <div className="contract-signature__terms" aria-label="Contenido del contrato">
          {contrato.contenido_html
            ? <iframe title={`Vista del contrato, versión ${contrato.version_hash}`} srcDoc={contrato.contenido_html} sandbox="" />
            : <><h4>Condiciones del contrato · {contrato.snapshot?.['terminosVersion'] || 'versión indicada'}</h4>
              <p>{contrato.snapshot?.['terminos'] || 'No hay términos guardados en esta versión.'}</p></>}
        </div>
        {!vence ? <button type="button" disabled={ocupado} onClick={() => void solicitar()}>{ocupado ? 'Solicitando…' : 'Solicitar código privado'}</button> : <>
          <p>El código fue enviado a tus notificaciones privadas de Petly. Vence a las{' '}
            <time dateTime={vence}>{new Date(vence).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</time>
          </p>
          <div className="contract-signature__actions">
            <button type="button" className="secondary" disabled={ocupado} aria-expanded={verAviso}
              aria-controls={verAviso ? `${id}-aviso` : undefined} onClick={() => setVerAviso(value => !value)}>
              <PetlyIcon name="bell" /> {verAviso ? 'Ocultar notificación' : 'Ver notificación'}
            </button>
            <button type="button" className="secondary" disabled={ocupado} onClick={() => void solicitar(true)}>Reenviar código</button>
          </div>
          {verAviso && <NotificacionFirma id={`${id}-aviso`} solicitudId={contrato.solicitud_id} version={contrato.version_hash}
            vence={vence} onUse={valor => { setCodigo(valor); setVerAviso(false); input.current?.focus(); }} />}
          <form onSubmit={event => void confirmar(event)}>
            <label htmlFor={`${id}-codigo`}>Código de seis dígitos</label>
            <input ref={input} id={`${id}-codigo`} value={codigo} onChange={event => setCodigo(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required aria-describedby={`${id}-ayuda`} />
            <p id={`${id}-ayuda`}>Puedes pegar los seis dígitos desde la notificación privada.</p>
            <label><input type="checkbox" checked={acepta} onChange={event => setAcepta(event.target.checked)} required /> Confirmo que revisé y acepto esta versión.</label>
            <button type="submit" disabled={ocupado || codigo.length !== 6 || !acepta}>{ocupado ? 'Confirmando…' : 'Confirmar mi firma'}</button>
          </form>
        </>}
        {todasFirmas && <p>Ambas partes firmaron. El documento final está {contrato.documento_disponible ? 'disponible' : 'preparándose'}.</p>}
        {error && <p role="alert">{error}</p>}
    </dialog>}
  </section>;
}
