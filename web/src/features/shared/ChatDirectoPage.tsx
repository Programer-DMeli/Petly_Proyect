import PetlyIcon from '../../components/PetlyIcon';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Feedback from '../../components/Feedback';
import { django, downloadDjango, errorMessage, json } from '../../services/http';

type Message = { id: number; remitente_id: number; propio: boolean; texto: string; creado_en: string; bienvenida_automatica: boolean; leido: boolean; adjuntos: { id: number; nombre_original: string; descarga: string }[] };
type Conversation = { id: number; solicitud_id: number | null; mascota_id: number | null; mascota: string; nombre_contacto: string; no_leidos: number; promedio_respuesta_horas: number | null; ultimo_mensaje: Message | null; bloqueada: boolean; bloqueada_por_mi: boolean; puede_enviar: boolean };
type Thread = { conversacion: Conversation; mensajes: Message[] };
type MessageUpdates = { mensajes: Message[]; leidos_hasta_id: number | null };

export default function ChatDirectoPage({ role }: { role: 'ADOPTANTE' | 'ALBERGUE' }) {
  const { id } = useParams();
  const rutaMensajes = role === 'ADOPTANTE' ? '/adoptante/mensajes' : '/albergue/mensajes';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const solicitudId = searchParams.get('solicitud');
  const mascotaId = searchParams.get('mascota');
  const shelterParam = searchParams.get('albergue');
  const shelterId = shelterParam && /^\d+$/.test(shelterParam) ? Number(shelterParam) : null;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [thread, setThread] = useState<Thread | null>(null);
  const threadRef = useRef<Thread | null>(null);
  const activeConversationRef = useRef<number | null>(id ? Number(id) : null);
  const [draft, setDraft] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [welcome, setWelcome] = useState('');
  const [reason, setReason] = useState('ACOSO');
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [threadError, setThreadError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [moderating, setModerating] = useState(false);
  const loadList = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await django<Conversation[]>('/api/mensajeria/conversaciones/?resumen=1', { signal });
      if (signal?.aborted) return;
      setConversations(result);
      setListError('');
      const current = threadRef.current;
      const conversation = result.find(item => item.id === activeConversationRef.current);
      if (current && conversation && current.conversacion.id === conversation.id &&
          (current.conversacion.bloqueada !== conversation.bloqueada ||
           current.conversacion.bloqueada_por_mi !== conversation.bloqueada_por_mi ||
           current.conversacion.puede_enviar !== conversation.puede_enviar)) {
        const updated = { ...current, conversacion: {
          ...conversation, promedio_respuesta_horas: current.conversacion.promedio_respuesta_horas,
        } };
        threadRef.current = updated;
        setThread(updated);
      }
      if (activeConversationRef.current === null && !shelterId && solicitudId === null && result.length) {
        activeConversationRef.current = result[0].id;
        void navigate(`${rutaMensajes}/${result[0].id}`, { replace: true });
      }
    } catch (e) { if (!signal?.aborted) setListError(errorMessage(e)); }
  }, [navigate, rutaMensajes, shelterId, solicitudId]);

  const loadThread = useCallback(async (signal?: AbortSignal) => {
    if (!id) { threadRef.current = null; setThread(null); return; }
    const conversationId = Number(id);
    setThreadError('');
    try {
      const result = await django<Thread>(`/api/mensajeria/conversaciones/${conversationId}/`, { signal });
      if (signal?.aborted || activeConversationRef.current !== conversationId) return;
      threadRef.current = result;
      setThread(result);
      const lastMessageId = result.mensajes.at(-1)?.id;
      if (lastMessageId != null && result.conversacion.no_leidos > 0) {
        await django(`/api/mensajeria/conversaciones/${conversationId}/leer/`, {
          method: 'POST', body: json({ hasta_id: lastMessageId }), signal,
        });
      }
    } catch (e) {
      if (!signal?.aborted && activeConversationRef.current === conversationId) setThreadError(errorMessage(e));
    }
  }, [id]);

  const pollMessages = useCallback(async (signal: AbortSignal) => {
    const active = threadRef.current;
    const conversationId = Number(id);
    if (!id || !active || active.conversacion.id !== conversationId) return;
    const cursor = active.mensajes.at(-1)?.id ?? 0;
    try {
      const updates = await django<MessageUpdates>(
        `/api/mensajeria/conversaciones/${conversationId}/mensajes/?despues_de_id=${cursor}`,
        { signal },
      );
      const current = threadRef.current;
      if (signal.aborted || activeConversationRef.current !== conversationId ||
          !current || current.conversacion.id !== conversationId) return;
      setThreadError('');
      const isRead = (message: Message) => updates.leidos_hasta_id != null && message.id <= updates.leidos_hasta_id;
      if (!updates.mensajes.length && !current.mensajes.some(message => message.propio && message.leido !== isRead(message))) return;
      const byId = new Map(current.mensajes.map(message => [message.id, message]));
      for (const message of updates.mensajes) byId.set(message.id, message);
      const merged: Thread = {
        ...current,
        mensajes: [...byId.values()]
          .sort((a, b) => a.id - b.id)
          .map(message => message.propio
            ? { ...message, leido: isRead(message) }
            : message),
      };
      threadRef.current = merged;
      setThread(merged);
      if (updates.mensajes.some(message => !message.propio)) {
        const lastMessageId = merged.mensajes.at(-1)?.id;
        if (lastMessageId != null) {
          await django(`/api/mensajeria/conversaciones/${conversationId}/leer/`, {
            method: 'POST', body: json({ hasta_id: lastMessageId }), signal,
          });
        }
      }
    } catch (e) {
      if (!signal.aborted && activeConversationRef.current === conversationId) setThreadError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    activeConversationRef.current = id ? Number(id) : null;
    setDraft('');
    setFile(null);
  }, [id]);
  useEffect(() => {
    const controller = new AbortController();
    void loadList(controller.signal);
    return () => controller.abort();
  }, [loadList]);
  useEffect(() => {
    if (id || (solicitudId === null && (role !== 'ADOPTANTE' || shelterId == null))) return;
    if (solicitudId !== null && (!/^[1-9]\d*$/.test(solicitudId) || (mascotaId !== null && !/^[1-9]\d*$/.test(mascotaId)))) {
      setError('El enlace al chat de la solicitud no es válido.');
      return;
    }
    let active = true;
    setError('');
    const context = solicitudId !== null
      ? { solicitud_id: solicitudId, ...(mascotaId && { mascota_id: mascotaId }) }
      : { albergue_id: shelterId };
    void django<Conversation>('/api/mensajeria/conversaciones/', {
      method: 'POST', body: json(context),
    }).then(conversation => {
      if (active) {
        const query = conversation.solicitud_id
          ? `?mascota=${conversation.mascota_id}&solicitud=${conversation.solicitud_id}` : '';
        void navigate(`${rutaMensajes}/${conversation.id}${query}`, { replace: true });
      }
    }).catch(e => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [id, mascotaId, navigate, role, rutaMensajes, shelterId, solicitudId]);
  useEffect(() => {
    if (role !== 'ALBERGUE') return;
    void django<{ texto: string }>('/api/mensajeria/bienvenida/').then(v => setWelcome(v.texto)).catch(e => setError(errorMessage(e)));
  }, [role]);
  useEffect(() => {
    const controller = new AbortController();
    const initial = loadThread(controller.signal);
    let timer: number;
    let nextList = Date.now() + 15000;
    async function tick() {
      if (controller.signal.aborted) return;
      if (!document.hidden) {
        if (id && threadRef.current?.conversacion.id !== Number(id)) await loadThread(controller.signal);
        else await pollMessages(controller.signal);
        if (!controller.signal.aborted && Date.now() >= nextList) {
          await loadList(controller.signal);
          nextList = Date.now() + 15000;
        }
      }
      if (!controller.signal.aborted) timer = window.setTimeout(() => void tick(), 5000);
    }
    void initial.then(() => { if (!controller.signal.aborted) timer = window.setTimeout(() => void tick(), 5000); });
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [id, loadList, loadThread, pollMessages]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if ((!draft.trim() && !file) || !id || busy) return;
    setBusy(true); setError('');
    try {
      const body = new FormData();
      if (draft.trim()) body.set('texto', draft.trim());
      if (file) body.set('archivo', file);
      await django(`/api/mensajeria/conversaciones/${id}/mensajes/`, { method: 'POST', body });
      setDraft(''); setFile(null);
      await loadThread(); await loadList();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  async function moderate(action: 'bloquear' | 'desbloquear' | 'reportar') {
    if (!id || moderating) return;
    if (action === 'bloquear' && !window.confirm('¿Bloquear a esta persona? Ya no podrá enviarte nuevos mensajes.')) return;
    setModerating(true);
    setError(''); setSuccess('');
    try {
      if (action !== 'reportar') {
        await django(`/api/mensajeria/conversaciones/${id}/${action}/`, { method: 'POST', body: json({}) });
        setSuccess(action === 'bloquear' ? 'Bloqueo aplicado.' : 'Retiraste tu bloqueo.');
        await loadThread(); await loadList();
      } else {
        await django(`/api/mensajeria/conversaciones/${id}/reportar/`, { method: 'POST', body: json({ motivo: reason }) });
        setSuccess('El reporte quedó registrado para revisión.');
      }
    } catch (e) { setError(errorMessage(e)); }
    finally { setModerating(false); }
  }

  async function saveWelcome() {
    try { await django('/api/mensajeria/bienvenida/', { method: 'PUT', body: json({ texto: welcome }) }); setSuccess('Mensaje de bienvenida guardado. Se enviará una vez al abrir nuevas conversaciones.'); }
    catch (e) { setError(errorMessage(e)); }
  }

  async function downloadAttachment(url: string, filename: string) {
    try { await downloadDjango(url, filename); }
    catch (e) { setError(errorMessage(e)); }
  }

  return <section className="card">
    <h1>Mensajes</h1>
    <Feedback error={error || threadError || listError} success={success} />
    {role === 'ALBERGUE' && <details className="card shelter-form-panel"><summary className="shelter-inline-title"><PetlyIcon name="message" /> Mensaje de bienvenida automática</summary><label>Texto que recibirán los adoptantes al abrir el chat<textarea maxLength={1000} value={welcome} onChange={e => setWelcome(e.target.value)} /></label><button type="button" onClick={() => void saveWelcome()}>Guardar bienvenida</button></details>}
    <div className="chat-directo-layout">
      <nav aria-label="Conversaciones" className="chat-directo-list">{conversations.map(item => <button type="button" key={item.id} aria-current={String(item.id) === id} onClick={() => {
        activeConversationRef.current = item.id;
        void navigate(`${rutaMensajes}/${item.id}`);
      }}><strong>{item.nombre_contacto}</strong><span>{item.mascota}{item.solicitud_id != null && ` · Solicitud #${item.solicitud_id}`}</span><small>{item.ultimo_mensaje?.texto || item.ultimo_mensaje?.adjuntos[0]?.nombre_original || 'Sin mensajes'}{item.no_leidos ? ` · ${item.no_leidos} sin leer` : ''}</small></button>)}{conversations.length === 0 && <p>Aún no hay conversaciones. Abre una desde una solicitud de adopción.</p>}</nav>
      <div className="chat-directo-thread">
        {thread && String(thread.conversacion.id) === id ? <>
          <header><h2>{thread.conversacion.nombre_contacto} · {thread.conversacion.mascota}{thread.conversacion.solicitud_id != null && ` · Solicitud #${thread.conversacion.solicitud_id}`}</h2><p>Tiempo promedio de respuesta: {thread.conversacion.promedio_respuesta_horas == null ? 'sin datos' : `${thread.conversacion.promedio_respuesta_horas} h`}</p></header>
          {thread.conversacion.bloqueada && <p role="status">Esta conversación tiene un bloqueo. {thread.conversacion.puede_enviar ? 'La otra persona no puede enviarte mensajes nuevos.' : 'Esta persona te bloqueó y no puedes enviarle mensajes.'}</p>}
          <div className="chat-directo-messages" aria-live="polite">{thread.mensajes.map(message => <article key={message.id} className={message.propio ? 'chat-directo-message mine' : 'chat-directo-message'}><p>{message.texto}</p>{message.adjuntos.map(fileItem => <button key={fileItem.id} type="button" className="secondary" onClick={() => void downloadAttachment(fileItem.descarga, fileItem.nombre_original)}>{fileItem.nombre_original} · descargar</button>)}<small>{message.bienvenida_automatica ? 'Bienvenida automática · ' : ''}{new Date(message.creado_en).toLocaleString('es-PE')}{message.propio && message.leido ? ' · Leído' : ''}</small></article>)}</div>
          <form key={id} onSubmit={e => void send(e)}><label htmlFor="chat-directo-draft" className={role === 'ALBERGUE' ? 'shelter-inline-title' : undefined}>{role === 'ALBERGUE' && <PetlyIcon name="message" />}Mensaje</label><textarea id="chat-directo-draft" maxLength={4000} value={draft} onChange={e => setDraft(e.target.value)} disabled={!thread.conversacion.puede_enviar} /><label>Adjunto (JPG, PNG o PDF; máximo 10 MB)<input type="file" accept="image/jpeg,image/png,application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} disabled={!thread.conversacion.puede_enviar} /></label>{file && <p>{file.name}</p>}<button disabled={!thread.conversacion.puede_enviar || busy || (!draft.trim() && !file)}>{busy ? 'Enviando…' : 'Enviar'}</button></form>
          <div className="chat-directo-actions"><label>Motivo del reporte<select value={reason} onChange={e => setReason(e.target.value)}><option value="ACOSO">Acoso o amenazas</option><option value="FRAUDE">Fraude o suplantación</option><option value="CONTENIDO">Contenido inapropiado</option><option value="OTRO">Otro motivo</option></select></label><button type="button" className="secondary" onClick={() => void moderate('reportar')}>Reportar conversación</button><details key={id}><summary>Opciones de conversación</summary><button type="button" className={thread.conversacion.bloqueada_por_mi ? 'secondary' : 'danger'} disabled={moderating} onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            void moderate(thread.conversacion.bloqueada_por_mi ? 'desbloquear' : 'bloquear');
          }}>{thread.conversacion.bloqueada_por_mi ? 'Desbloquear' : 'Bloquear'}</button></details></div>
        </> : id ? <p role="status">{threadError ? 'Volviendo a intentar cargar la conversación…' : 'Cargando conversación…'}</p>
          : <p>Selecciona una conversación para ver los mensajes.</p>}
      </div>
    </div>
  </section>;
}
