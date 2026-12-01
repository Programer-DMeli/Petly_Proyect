import PetlyIcon from '../../components/PetlyIcon';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Feedback from '../../components/Feedback';
import { ApiError, django, downloadDjango, errorMessage, json, mediaUrl, spring } from '../../services/http';
import { ConfirmarMensajesNoLeidosContext } from '../../services/mensajesNoLeidos';
import './chat-directo-adoptante.css';
import './chat-directo-albergue.css';

type Message = { id: number; remitente_id: number; propio: boolean; texto: string; creado_en: string; bienvenida_automatica: boolean; leido: boolean; adjuntos: { id: number; nombre_original: string; descarga: string }[] };
type Conversation = { id: number; solicitud_id: number | null; mascota_id: number | null; mascota: string; nombre_contacto: string; albergue_nombre?: string; albergue_id?: number | null; no_leidos: number; promedio_respuesta_horas: number | null; ultimo_mensaje: Message | null; bloqueada: boolean; bloqueada_por_mi: boolean; puede_enviar: boolean };
type Thread = { conversacion: Conversation; mensajes: Message[] };
type MessageUpdates = { mensajes: Message[]; leidos_hasta_id: number | null };
type ReadSummary = { no_leidos: number; total_no_leidos: number };
type ReadConfirmation = { cursor: number; revision: number; noLeidos: number };

const THREAD_POLL_MS = 2_000;
const LIST_POLL_MS = 15_000;

function lastIncomingMessageId(messages: Message[]) {
  for (let index = messages.length - 1; index >= 0; index--) {
    if (!messages[index].propio) return messages[index].id;
  }
}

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
  const [listLoaded, setListLoaded] = useState(false);
  const [conversationSearch, setConversationSearch] = useState('');
  const [shelterFilter, setShelterFilter] = useState<'todas' | 'no-leidas' | 'solicitudes'>('todas');
  const [thread, setThread] = useState<Thread | null>(null);
  const threadRef = useRef<Thread | null>(null);
  const activeConversationRef = useRef<number | null>(id ? Number(id) : null);
  const readConfirmations = useRef(new Map<number, ReadConfirmation>());
  const readRevision = useRef(0);
  const confirmarNoLeidos = useContext(ConfirmarMensajesNoLeidosContext);
  const [transcript, setTranscript] = useState<HTMLDivElement | null>(null);
  const [visibleTranscript, setVisibleTranscript] = useState<HTMLDivElement | null>(null);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const [draft, setDraft] = useState('');
  const insertarSalto = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [welcome, setWelcome] = useState('');
  const [welcomePreview, setWelcomePreview] = useState(false);
  const [welcomeSaving, setWelcomeSaving] = useState(false);
  const [reason, setReason] = useState('ACOSO');
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [threadError, setThreadError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [moderating, setModerating] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [fileError, setFileError] = useState('');
  const [photos, setPhotos] = useState<Record<number, string | null>>({});
  const photoRequests = useRef(new Set<number>());
  const menuRef = useRef<HTMLDivElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const selectionRef = useRef({ start: 0, end: 0 });
  const reportRef = useRef<HTMLDialogElement>(null);
  const blockRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const shelter = role === 'ALBERGUE';

  useEffect(() => {
    for (const item of conversations) {
      const petId = item.mascota_id;
      if (!petId || photoRequests.current.has(petId)) continue;
      photoRequests.current.add(petId);
      void spring<{ fotografiaUrl?: string | null }>(`/api/catalogo/${petId}`)
        .then(pet => setPhotos(current => ({ ...current, [petId]: pet.fotografiaUrl ?? null })))
        .catch(() => setPhotos(current => ({ ...current, [petId]: null })));
    }
  }, [conversations, shelter]);
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [menuOpen]);
  useEffect(() => {
    if (!emojiOpen) return;
    const outside = (event: PointerEvent) => { if (!emojiRef.current?.contains(event.target as Node)) setEmojiOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setEmojiOpen(false); emojiRef.current?.querySelector<HTMLButtonElement>('button')?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [emojiOpen]);
  useEffect(() => {
    const dialog = reportRef.current;
    if (!dialog) return;
    if (reportOpen && !dialog.open) dialog.showModal();
    else if (!reportOpen && dialog.open) dialog.close();
  }, [reportOpen]);
  useEffect(() => {
    const dialog = blockRef.current;
    if (!dialog) return;
    if (blockOpen && !dialog.open) dialog.showModal();
    else if (!blockOpen && dialog.open) dialog.close();
  }, [blockOpen]);
  const loadList = useCallback(async (signal?: AbortSignal) => {
    const revision = readRevision.current;
    try {
      const result = await django<Conversation[]>('/api/mensajeria/conversaciones/?resumen=1', { signal });
      if (signal?.aborted) return;
      setConversations(result.map(item => {
        const confirmed = readConfirmations.current.get(item.id);
        if (!confirmed) return item;
        if (confirmed.revision > revision) return { ...item, no_leidos: confirmed.noLeidos };
        if (confirmed.noLeidos === 0 && (item.ultimo_mensaje?.id ?? 0) <= confirmed.cursor) {
          return { ...item, no_leidos: 0 };
        }
        return item;
      }));
      setListError('');
      setListLoaded(true);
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
      const hasIncoming = updates.mensajes.some(message => !message.propio);
      const merged: Thread = {
        ...current,
        conversacion: hasIncoming && current.conversacion.no_leidos === 0
          ? { ...current.conversacion, no_leidos: 1 } : current.conversacion,
        mensajes: [...byId.values()]
          .sort((a, b) => a.id - b.id)
          .map(message => message.propio
            ? { ...message, leido: isRead(message) }
            : message),
      };
      threadRef.current = merged;
      setThread(merged);
    } catch (e) {
      if (!signal.aborted && activeConversationRef.current === conversationId) setThreadError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    const onVisibility = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!transcript) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisibleTranscript(entry.isIntersecting ? transcript : null);
    });
    observer.observe(transcript);
    return () => observer.disconnect();
  }, [transcript]);

  const conversationId = Number(id);
  const readCursor = thread?.conversacion.id === conversationId && thread.conversacion.no_leidos > 0
    ? lastIncomingMessageId(thread.mensajes) : undefined;

  useEffect(() => {
    if (!pageVisible || !transcript?.isConnected || visibleTranscript !== transcript || readCursor == null ||
        readCursor <= (readConfirmations.current.get(conversationId)?.cursor ?? 0)) return;

    const controller = new AbortController();
    let retry: number | undefined;
    let delay = 2_000;
    async function confirm() {
      if (document.hidden || activeConversationRef.current !== conversationId) return;
      try {
        const summary = await django<ReadSummary | undefined>(
          `/api/mensajeria/conversaciones/${conversationId}/leer/?resumen=1`, {
            method: 'POST', body: json({ hasta_id: readCursor }), signal: controller.signal,
          },
        );
        if (controller.signal.aborted || readCursor == null) return;
        const noLeidos = summary?.no_leidos ?? 0;
        readConfirmations.current.set(conversationId, { cursor: readCursor, revision: ++readRevision.current, noLeidos });
        setConversations(previous => previous.map(item => item.id === conversationId ? { ...item, no_leidos: noLeidos } : item));
        if (summary) confirmarNoLeidos(summary.total_no_leidos);
      } catch (cause) {
        const transient = !(cause instanceof ApiError) || cause.status >= 500 || cause.status === 408 || cause.status === 429;
        if (!controller.signal.aborted && transient) {
          retry = window.setTimeout(() => void confirm(), delay);
          delay = Math.min(delay * 2, 15_000);
        }
      }
    }

    void confirm();
    return () => {
      controller.abort();
      window.clearTimeout(retry);
    };
  }, [conversationId, readCursor, pageVisible, transcript, visibleTranscript, confirmarNoLeidos]);

  useEffect(() => {
    activeConversationRef.current = id ? Number(id) : null;
    setDraft('');
    setFile(null);
    setFileError(''); setMenuOpen(false); setInfoOpen(false); setReportOpen(false); setBlockOpen(false); setEmojiOpen(false);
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
    let timer: number;
    let running = true;
    let nextList = Date.now() + LIST_POLL_MS;
    const schedule = () => { timer = window.setTimeout(() => void tick(), id ? THREAD_POLL_MS : LIST_POLL_MS); };
    async function tick() {
      if (controller.signal.aborted || running) return;
      window.clearTimeout(timer);
      running = true;
      try {
        if (!document.hidden) {
          if (id && threadRef.current?.conversacion.id !== Number(id)) await loadThread(controller.signal);
          else await pollMessages(controller.signal);
          if (!controller.signal.aborted && Date.now() >= nextList) {
            await loadList(controller.signal);
            nextList = Date.now() + LIST_POLL_MS;
          }
        }
      } finally {
        running = false;
        if (!controller.signal.aborted) schedule();
      }
    }
    const onVisibility = () => { if (!document.hidden) void tick(); };
    void loadThread(controller.signal).finally(() => {
      running = false;
      if (!controller.signal.aborted) schedule();
    });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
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
    setModerating(true);
    setError(''); setSuccess('');
    try {
      if (action !== 'reportar') {
        await django(`/api/mensajeria/conversaciones/${id}/${action}/`, { method: 'POST', body: json({}) });
        setBlockOpen(false);
        setSuccess(action === 'bloquear' ? 'Bloqueo aplicado.' : 'Retiraste tu bloqueo.');
        await loadThread(); await loadList();
      } else {
        await django(`/api/mensajeria/conversaciones/${id}/reportar/`, { method: 'POST', body: json({ motivo: reason }) });
        setReportOpen(false);
        setSuccess('El reporte quedó registrado para revisión.');
      }
    } catch (e) { setError(errorMessage(e)); }
    finally { setModerating(false); }
  }

  async function saveWelcome() {
    if (welcomeSaving) return;
    setWelcomeSaving(true); setError(''); setSuccess('');
    try { await django('/api/mensajeria/bienvenida/', { method: 'PUT', body: json({ texto: welcome }) }); setSuccess(welcome.trim() ? 'Mensaje de bienvenida guardado. Se enviará una vez al abrir nuevas conversaciones.' : 'Mensaje de bienvenida desactivado.'); }
    catch (e) { setError(errorMessage(e)); }
    finally { setWelcomeSaving(false); }
  }

  async function downloadAttachment(url: string, filename: string) {
    try { await downloadDjango(url, filename); }
    catch (e) { setError(errorMessage(e)); }
  }

  function chooseFile(selected: File | null) {
    setFileError('');
    if (!selected) { setFile(null); return; }
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(selected.type) || !/\.(jpe?g|png|pdf)$/i.test(selected.name)) {
      setFile(null); setFileError('Selecciona un archivo JPG, PNG o PDF.');
    } else if (selected.size > 10 * 1024 * 1024) {
      setFile(null); setFileError('El archivo supera el máximo de 10 MB.');
    } else setFile(selected);
    if (fileRef.current) fileRef.current.value = '';
  }
  function insertEmoji(emoji: string) {
    const { start, end } = selectionRef.current;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    if (next.length > 4000) return;
    const caret = start + emoji.length;
    setDraft(next);
    selectionRef.current = { start: caret, end: caret };
    setEmojiOpen(false);
    window.requestAnimationFrame(() => { draftRef.current?.focus(); draftRef.current?.setSelectionRange(caret, caret); });
  }
  function avatar(conversation: Conversation) {
    const url = conversation.mascota_id ? photos[conversation.mascota_id] : null;
    return <span className="adopter-chat__avatar">{url ? <img src={mediaUrl(url)} alt="" onError={() => { if (conversation.mascota_id) setPhotos(current => ({ ...current, [conversation.mascota_id as number]: null })); }} /> : <PetlyIcon name="paw" />}</span>;
  }
  const normalizeSearch = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-PE');
  const query = normalizeSearch(conversationSearch.trim());
  const visibleConversations = conversations.filter(item => (!query || normalizeSearch(`${item.nombre_contacto} ${item.mascota} ${item.solicitud_id ?? ''}`).includes(query)) && (!shelter || shelterFilter === 'todas' || (shelterFilter === 'no-leidas' ? item.no_leidos > 0 : item.solicitud_id != null)));

  return (
    <section className={shelter ? 'card chat-directo-panel--shelter' : 'card adopter-chat'}>
      {shelter ? <header className="shelter-chat-heading"><span><PetlyIcon name="message" /></span><div><h1>Mensajes</h1><p>Gestiona tus conversaciones con los adoptantes.</p></div><div className="shelter-chat-heading__decoration" aria-hidden="true"><PetlyIcon name="paw" /><img src="/images/mensajes-albergue-mascotas.png" alt="" /><PetlyIcon name="paw" /><PetlyIcon name="paw" /><PetlyIcon name="paw" /></div></header> : <header className="adopter-chat__heading">
        <span><PetlyIcon name="message" /></span>
        <div>
          <h1>Mensajes</h1>
          <p>Comunícate con los albergues sobre tus solicitudes de adopción.</p>
        </div>
      </header>}
      <Feedback error={error || threadError || listError} success={success} />
      <div className="chat-directo-layout">
        <nav aria-label="Conversaciones" className="chat-directo-list">
          {shelter && <h2><PetlyIcon name="message" /> Conversaciones ({conversations.length})</h2>}
          <div className="adopter-chat__search">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" />
            </svg>
            <input type="search" aria-label="Buscar conversación" placeholder="Buscar conversación…"
              value={conversationSearch} onChange={event => setConversationSearch(event.target.value)} />
          </div>
          {shelter && <div className="shelter-chat-filters" aria-label="Filtrar conversaciones"><button type="button" aria-pressed={shelterFilter === 'todas'} onClick={() => setShelterFilter('todas')}>Todas ({conversations.length})</button><button type="button" aria-pressed={shelterFilter === 'no-leidas'} onClick={() => setShelterFilter('no-leidas')}>No leídas ({conversations.filter(item => item.no_leidos > 0).length})</button><button type="button" aria-pressed={shelterFilter === 'solicitudes'} onClick={() => setShelterFilter('solicitudes')}>Solicitudes</button></div>}
          {visibleConversations.map(item => {
            const preview = item.ultimo_mensaje?.texto || item.ultimo_mensaje?.adjuntos[0]?.nombre_original || 'Sin mensajes';
            return (
              <button type="button" key={item.id} aria-current={String(item.id) === id} onClick={() => {
                activeConversationRef.current = item.id;
                void navigate(`${rutaMensajes}/${item.id}`);
              }}>
                {avatar(item)}
                <strong>{item.nombre_contacto}</strong>
                <span className="chat-directo-list__context">
                  {item.mascota}{item.solicitud_id != null && ` · Solicitud #${item.solicitud_id}`}
                </span>
                <small className="chat-directo-list__preview">{preview}</small>
                {item.ultimo_mensaje && <time className="adopter-chat__list-time" dateTime={item.ultimo_mensaje.creado_en}>{new Date(item.ultimo_mensaje.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</time>}
                {!shelter && item.no_leidos > 0 && <span className="adopter-chat__unread" aria-label={`${item.no_leidos} sin leer`}>{item.no_leidos > 99 ? '99+' : item.no_leidos}</span>}
                {shelter && item.no_leidos > 0 && (
                  <span className="chat-directo-list__unread">
                    <span aria-hidden="true">{item.no_leidos > 99 ? '99+' : item.no_leidos}</span>
                    <span className="visually-hidden">{item.no_leidos} sin leer</span>
                  </span>
                )}
              </button>
            );
          })}
          {shelter && visibleConversations.length === 0 && <p role="status">{listError ? 'No se pudieron cargar las conversaciones.' : !listLoaded ? 'Cargando conversaciones…' : conversations.length ? 'No encontramos conversaciones con estos filtros.' : 'Aún no hay conversaciones.'}</p>}
          {!shelter && visibleConversations.length === 0 && (
            listError ? <p className="adopter-chat__list-status">No se pudieron cargar las conversaciones.</p>
              : !listLoaded ? <p className="adopter-chat__list-status" role="status">Cargando conversaciones…</p>
              : conversations.length > 0 ? <p className="adopter-chat__list-status" role="status">No encontramos conversaciones con esa búsqueda.</p>
              : <div className="adopter-chat__empty-list">
                <div className="adopter-chat__empty-icon" aria-hidden="true">
                  <PetlyIcon name="message" />
                </div>
                <h2>Aún no hay conversaciones</h2>
                <p>Cuando realices una solicitud de adopción, podrás comunicarte aquí con el albergue.</p>
                <Link className="button secondary" to="/adoptante/solicitudes"><PetlyIcon name="file" />Ver mis solicitudes</Link>
              </div>
          )}
        </nav>
        <div className="chat-directo-thread">
          {thread && String(thread.conversacion.id) === id ? (
            <>
              <header className="chat-directo-thread__heading">
                {avatar(thread.conversacion)}
                <div>
                  <h2>
                    {thread.conversacion.nombre_contacto}
                  </h2>
                  <p>{thread.conversacion.mascota || 'Consulta general'}{thread.conversacion.solicitud_id != null && ` · Solicitud #${thread.conversacion.solicitud_id}`}</p>
                  {(shelter || thread.conversacion.promedio_respuesta_horas != null) && <p>Tiempo promedio de respuesta: {thread.conversacion.promedio_respuesta_horas == null ? 'sin datos' : `${thread.conversacion.promedio_respuesta_horas} h`}</p>}
                </div>
                {shelter && <div className="shelter-chat-menu" ref={menuRef}><button ref={menuButtonRef} type="button" aria-label="Opciones de conversación" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><circle cx="12" cy="5" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="12" cy="19" r="1.7" /></svg></button>{menuOpen && <div className="shelter-chat-menu__popup"><button className="shelter-chat-menu__report" type="button" onClick={() => { setMenuOpen(false); setError(''); setReason(''); setReportOpen(true); }}><PetlyIcon name="flag" /> Reportar conversación</button><button className="shelter-chat-menu__block" type="button" disabled={moderating} onClick={() => { setMenuOpen(false); setError(''); if (thread.conversacion.bloqueada_por_mi) void moderate('desbloquear'); else setBlockOpen(true); }}><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></svg>{thread.conversacion.bloqueada_por_mi ? 'Desbloquear' : 'Bloquear'}</button></div>}</div>}
                {!shelter && <div className="adopter-chat__header-actions" ref={menuRef}>
                  <button type="button" aria-label="Información de la conversación" aria-expanded={infoOpen} onClick={() => { setInfoOpen(value => !value); setMenuOpen(false); }}><PetlyIcon name="info" /></button>
                  <button ref={menuButtonRef} type="button" aria-label="Opciones de conversación" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>•••</button>
                  {menuOpen && <div className="adopter-chat__menu">
                    <button className="adopter-chat__report-option" type="button" onClick={() => { setMenuOpen(false); setError(''); setReportOpen(true); }}><PetlyIcon name="flag" /> Reportar conversación</button>
                    <button className="adopter-chat__block-option" type="button" disabled={moderating} onClick={() => { setMenuOpen(false); setError(''); if (thread.conversacion.bloqueada_por_mi) void moderate('desbloquear'); else setBlockOpen(true); }}><PetlyIcon name="shield" /> {thread.conversacion.bloqueada_por_mi ? 'Desbloquear' : 'Bloquear'}</button>
                  </div>}
                </div>}
              </header>
              {!shelter && infoOpen && <aside className="adopter-chat__info" aria-label="Información de la conversación">
                <div><h3>Información de la conversación</h3><button type="button" aria-label="Cerrar información" onClick={() => setInfoOpen(false)}>×</button></div>
                {avatar(thread.conversacion)}
                {thread.conversacion.mascota && <p><strong>Mascota</strong><br />{thread.conversacion.mascota}</p>}
                <p><strong>Albergue</strong><br />{thread.conversacion.albergue_nombre || thread.conversacion.nombre_contacto}</p>
                {thread.conversacion.solicitud_id != null && <p><strong>Solicitud</strong><br />#{thread.conversacion.solicitud_id}</p>}
              </aside>}
              {thread.conversacion.bloqueada && (
                <p role="status">
                  Esta conversación tiene un bloqueo. {thread.conversacion.puede_enviar
                    ? 'La otra persona no puede enviarte mensajes nuevos.'
                    : 'Esta persona te bloqueó y no puedes enviarle mensajes.'}
                </p>
              )}
              <div ref={setTranscript} className="chat-directo-messages" aria-live="polite">
                {thread.mensajes.length === 0 && (
                  <p className="chat-directo-messages__empty">Aún no hay mensajes en esta conversación.</p>
                )}
                {thread.mensajes.map(message => (
                  <article key={message.id} className={message.propio ? 'chat-directo-message mine' : 'chat-directo-message'}>
                    <p>{message.texto}</p>
                    {message.adjuntos.map(fileItem => (
                      <button key={fileItem.id} type="button" className="secondary"
                        onClick={() => void downloadAttachment(fileItem.descarga, fileItem.nombre_original)}>
                        {fileItem.nombre_original} · descargar
                      </button>
                    ))}
                    <small>
                      {message.bienvenida_automatica ? 'Bienvenida automática · ' : ''}
                      {new Date(message.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                      {message.propio && message.leido ? ' · Leído' : ''}
                    </small>
                  </article>
                ))}
              </div>
              <form key={id} className="chat-directo-compose" onSubmit={e => void send(e)}>
                <label htmlFor="chat-directo-draft" className="visually-hidden">
                  Mensaje
                </label>
                {!shelter && file && <div className="adopter-chat__file"><PetlyIcon name="file" /><span><strong>{file.name}</strong><small>{(file.size / 1024).toFixed(1)} KB</small></span><button type="button" aria-label="Quitar archivo" onClick={() => { setFile(null); setFileError(''); }}>×</button></div>}
                {!shelter && fileError && <p className="adopter-chat__file-error" role="alert">{fileError}</p>}
                <textarea ref={draftRef} id="chat-directo-draft" maxLength={4000} value={draft} enterKeyHint="send" placeholder="Escribe un mensaje…"
                  onSelect={event => { selectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; }}
                  onChange={event => {
                    const input = event.nativeEvent as InputEvent;
                    const esEnterDelTecladoVirtual = !insertarSalto.current && !input.isComposing
                      && (input.inputType === 'insertLineBreak' || input.inputType === 'insertParagraph');
                    insertarSalto.current = false;
                    if (esEnterDelTecladoVirtual) {
                      if (!busy && thread.conversacion.puede_enviar && (draft.trim() || file)) {
                        event.currentTarget.form?.requestSubmit();
                      }
                      return;
                    }
                    selectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd };
                    setDraft(event.target.value);
                  }}
                  onKeyDown={event => {
                    insertarSalto.current = event.key === 'Enter' && (event.shiftKey || event.nativeEvent.isComposing);
                    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    if (!event.repeat && !busy && thread.conversacion.puede_enviar && (draft.trim() || file)) {
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  disabled={!thread.conversacion.puede_enviar} />
                {!shelter && <div className="adopter-chat__emoji" ref={emojiRef}>
                  <button type="button" className="adopter-chat__emoji-trigger" aria-label="Elegir emoji" aria-expanded={emojiOpen}
                    disabled={!thread.conversacion.puede_enviar} onClick={() => setEmojiOpen(value => !value)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 2.4 3 4 3s3-1 4-3M9 9h.01M15 9h.01"/></svg>
                  </button>
                  {emojiOpen && <div className="adopter-chat__emoji-picker" role="group" aria-label="Emojis">
                    {['😊', '😄', '🥰', '🐶', '🐱', '🐾', '❤️', '💚', '👍', '🙏', '🎉', '👋'].map(emoji =>
                      <button type="button" key={emoji} aria-label={`Insertar ${emoji}`} onClick={() => insertEmoji(emoji)}>{emoji}</button>)}
                  </div>}
                </div>}
                <label className="chat-directo-compose__attachment">
                  <span className="visually-hidden">Adjuntar archivo (JPG, PNG o PDF; máximo 10 MB)</span><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m21 11-8.8 8.8a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" /></svg>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,application/pdf"
                    onChange={e => shelter ? setFile(e.target.files?.[0] ?? null) : chooseFile(e.target.files?.[0] ?? null)} disabled={!thread.conversacion.puede_enviar} />
                </label>
                {shelter && file && <p className="chat-directo-compose__filename">{file.name}</p>}
                <button type="submit" aria-label={busy ? 'Enviando mensaje' : 'Enviar mensaje'} aria-busy={busy} disabled={!thread.conversacion.puede_enviar || busy || (!draft.trim() && !file)}>
                  <PetlyIcon name="send" />
                </button>
                {!shelter && <small className="adopter-chat__attachment-hint">Adjunto (JPG, PNG o PDF; máximo 10 MB)</small>}
              </form>
              {shelter && reportOpen && <div className="shelter-chat-report" role="dialog" aria-modal="false" aria-labelledby="shelter-report-title"><div className="shelter-chat-report__heading"><PetlyIcon name="flag" /><h2 id="shelter-report-title">Reportar conversación</h2><button type="button" aria-label="Cerrar reporte" onClick={() => setReportOpen(false)}>×</button></div><p>Cuéntanos el motivo del reporte para poder revisarlo.</p><div className="chat-directo-actions">
                <label>
                  Motivo del reporte
                  <select value={reason} onChange={e => setReason(e.target.value)}>
                    <option value="" disabled>Selecciona un motivo...</option>
                    <option value="ACOSO">Acoso o amenazas</option>
                    <option value="FRAUDE">Fraude o suplantación</option>
                    <option value="CONTENIDO">Contenido inapropiado</option>
                    <option value="OTRO">Otro motivo</option>
                  </select>
                </label>
                {error && <Feedback error={error} />}
                <div className="shelter-chat-report__buttons"><button type="button" className="secondary" onClick={() => setReportOpen(false)}>Cancelar</button><button type="button" disabled={moderating || !reason} onClick={() => void moderate('reportar')}>{moderating ? 'Enviando…' : 'Enviar reporte'}</button></div>
              </div></div>}
              {!shelter && <dialog ref={reportRef} className="adopter-chat__report" aria-labelledby="report-title"
                onCancel={event => { event.preventDefault(); if (!moderating) setReportOpen(false); }}
                onClose={() => { setReportOpen(false); menuButtonRef.current?.focus(); }}>
                <div className="adopter-chat__report-heading"><span><PetlyIcon name="flag" /></span><h2 id="report-title">Reportar conversación</h2><button type="button" aria-label="Cerrar reporte" disabled={moderating} onClick={() => setReportOpen(false)}>×</button></div>
                <p>Selecciona el motivo del reporte:</p>
                <fieldset className="adopter-chat__report-reasons" disabled={moderating}><legend className="visually-hidden">Motivo del reporte</legend>
                  {[['ACOSO', 'Acoso o amenazas'], ['CONTENIDO', 'Contenido inapropiado'], ['FRAUDE', 'Fraude o suplantación'], ['OTRO', 'Otro motivo']].map(([value, label]) =>
                    <label key={value} className={reason === value ? 'is-selected' : ''}><input type="radio" name="motivo-reporte" value={value} checked={reason === value} onChange={() => setReason(value)} />{label}</label>)}
                </fieldset>
                {error && <Feedback error={error} />}
                <div className="adopter-chat__report-actions"><button type="button" className="secondary" disabled={moderating} onClick={() => setReportOpen(false)}>Cancelar</button>
                  <button type="button" disabled={moderating} onClick={() => void moderate('reportar')}>{moderating ? 'Enviando…' : 'Enviar reporte'}</button></div>
              </dialog>}
              <dialog ref={blockRef} className="adopter-chat__report adopter-chat__block" aria-labelledby="block-title" aria-describedby="block-description"
                onCancel={event => { event.preventDefault(); if (!moderating) setBlockOpen(false); }}
                onClose={() => { setBlockOpen(false); menuButtonRef.current?.focus(); }}>
                <div className="adopter-chat__report-heading"><span><PetlyIcon name="shield" /></span><h2 id="block-title">Bloquear conversación</h2><button type="button" aria-label="Cerrar" disabled={moderating} onClick={() => setBlockOpen(false)}>×</button></div>
                <p id="block-description">¿Quieres bloquear a {thread.conversacion.nombre_contacto}? Esta persona ya no podrá enviarte nuevos mensajes.</p>
                {error && <Feedback error={error} />}
                <div className="adopter-chat__report-actions"><button type="button" className="secondary" disabled={moderating} onClick={() => setBlockOpen(false)}>Cancelar</button>
                  <button type="button" disabled={moderating} onClick={() => void moderate('bloquear')}>{moderating ? 'Bloqueando…' : 'Bloquear'}</button></div>
              </dialog>
            </>
          ) : id ? (
            <p role="status">{threadError ? 'Volviendo a intentar cargar la conversación…' : 'Cargando conversación…'}</p>
          ) : shelter ? <p>Selecciona una conversación para ver los mensajes.</p> : (
            <div className="adopter-chat__empty-thread">
              <img src="/images/historia-adopcion-mascotas.png" alt="" width="1672" height="941" />
              <h2>Selecciona una conversación</h2>
              <p>Elige un chat de la lista para ver los mensajes.</p>
            </div>
          )}
        </div>
      </div>
      {shelter && <section className="shelter-welcome" aria-labelledby="shelter-welcome-title">
        <header className="shelter-welcome__header"><span className="shelter-welcome__icon"><PetlyIcon name="mail" /></span><div><h2 id="shelter-welcome-title">Mensaje de bienvenida automática</h2><p>Define el mensaje que recibirán los adoptantes al iniciar una conversación.</p></div>
        </header>
        <div className="shelter-welcome__content"><div className="shelter-welcome__art"><img src="/images/bienvenida-albergue.png" alt="" /></div><div className="shelter-welcome__editor">
          <label htmlFor="shelter-welcome-text">Mensaje de bienvenida</label><textarea id="shelter-welcome-text" maxLength={1000} value={welcome} onChange={event => setWelcome(event.target.value)} placeholder="Escribe tu mensaje de bienvenida..." />
          <div className="shelter-welcome__actions"><button type="button" disabled={welcomeSaving} onClick={() => void saveWelcome()}><PetlyIcon name="save" /> {welcomeSaving ? 'Guardando…' : 'Guardar cambios'}</button><button type="button" className="secondary" aria-expanded={welcomePreview} onClick={() => setWelcomePreview(value => !value)}><PetlyIcon name="image" /> {welcomePreview ? 'Ocultar vista previa' : 'Vista previa'}</button></div>
          {welcomePreview && <div className="shelter-welcome__preview"><strong>Vista previa</strong><p>{welcome.trim() || 'Escribe un mensaje para verlo aquí.'}</p></div>}
        </div><aside className="shelter-welcome__tips"><h3><PetlyIcon name="sparkle" /> Consejos</h3><ul><li><PetlyIcon name="check" /> Sé amable y cercano.</li><li><PetlyIcon name="check" /> Indica tu disposición a responder.</li><li><PetlyIcon name="check" /> Puedes mencionar tiempos de respuesta.</li></ul></aside></div>
      </section>}
    </section>
  );
}
