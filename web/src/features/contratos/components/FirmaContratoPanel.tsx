import { useEffect, useRef, useState } from 'react';
import { django, errorMessage, json } from '../../../services/http';
import type { ContratoAdopcion } from '../../../services/types';
import './firma-contrato.css';

type Props = {
  contrato: ContratoAdopcion;
  role: 'ADOPTANTE' | 'ALBERGUE';
  onChange: (contrato: ContratoAdopcion) => void;
  buttonLabel?: string;
};

export default function FirmaContratoPanel({ contrato, role, onChange, buttonLabel = 'Revisar y firmar' }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [vence, setVence] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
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

  async function confirmar(event: React.FormEvent) {
    event.preventDefault(); setOcupado(true); setError('');
    try {
      const updated = await django<ContratoAdopcion>(`${endpoint}firma/confirmar/`, {
        method: 'POST', body: json({ version_hash: contrato.version_hash, codigo, acepta }),
      });
      onChange(updated); setAbierto(false); setCodigo(''); setVence(null);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setOcupado(false); }
  }

  return <section className="contract-signature" aria-label="Firmas del contrato">
    <h4>Firma electrónica con código</h4>
    <p>Versión <code>{contrato.version_hash?.slice(0, 16) || '—'}</code></p>
    <ul>{(contrato.firmas ?? []).map(firma => <li key={firma.rol}>{firma.parte}: {firma.firmado ? 'firmó esta versión' : 'firma pendiente'}</li>)}</ul>
    {!miFirma && contrato.estado !== 'FIRMADO' && <button type="button" className="secondary" onClick={() => { setAbierto(true); setError(''); }}>{buttonLabel}</button>}
    {miFirma && <p role="status">Tu consentimiento quedó registrado para esta versión.</p>}
    {abierto && <dialog ref={dialog} aria-labelledby="contract-sign-title" className="contract-signature__dialog" onCancel={event => { event.preventDefault(); setAbierto(false); }}>
        <button type="button" className="contract-signature__close" aria-label="Cerrar" onClick={() => setAbierto(false)}>×</button>
        <h3 id="contract-sign-title">Revisar y firmar contrato</h3>
        <p>Firmas como <strong>{role === 'ADOPTANTE' ? 'adoptante titular' : 'responsable autorizado del albergue'}</strong>.</p>
        <p>Solicitud #{contrato.solicitud_id} · versión <code>{contrato.version_hash}</code></p>
        <div className="contract-signature__terms" aria-label="Contenido del contrato">
          {contrato.contenido_html
            ? <iframe title={`Vista del contrato, versión ${contrato.version_hash}`} srcDoc={contrato.contenido_html} sandbox="" />
            : <><h4>Condiciones del contrato · {contrato.snapshot?.['terminosVersion'] || 'versión indicada'}</h4>
              <p>{contrato.snapshot?.['terminos'] || 'No hay términos guardados en esta versión.'}</p></>}
        </div>
        {!vence ? <button type="button" disabled={ocupado} onClick={() => void solicitar()}>{ocupado ? 'Solicitando…' : 'Solicitar código privado'}</button> : <>
          <p>El código fue enviado a tus notificaciones privadas de Petly. Vence {new Date(vence).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}.</p>
          <form onSubmit={event => void confirmar(event)}>
            <label htmlFor="contract-sign-code">Código de seis dígitos</label>
            <input ref={input} id="contract-sign-code" value={codigo} onChange={event => setCodigo(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required aria-describedby="contract-sign-paste" />
            <p id="contract-sign-paste">Puedes pegar los seis dígitos desde la notificación privada.</p>
            <label><input type="checkbox" checked={acepta} onChange={event => setAcepta(event.target.checked)} required /> Confirmo que revisé y acepto esta versión.</label>
            <button type="submit" disabled={ocupado || codigo.length !== 6 || !acepta}>{ocupado ? 'Confirmando…' : 'Confirmar mi firma'}</button>
          </form>
          <button type="button" className="secondary" disabled={ocupado} onClick={() => void solicitar(true)}>Reenviar código</button>
        </>}
        {todasFirmas && <p>Ambas partes firmaron. El documento final está {contrato.documento_disponible ? 'disponible' : 'preparándose'}.</p>}
        {error && <p role="alert">{error}</p>}
    </dialog>}
  </section>;
}
