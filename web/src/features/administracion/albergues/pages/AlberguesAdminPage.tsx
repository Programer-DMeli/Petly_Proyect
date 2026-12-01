import AdminSectionHeader from '../../../../components/AdminSectionHeader';
import { zodResolver } from '@hookform/resolvers/zod';
import { useDialogFocus } from '../../../../services/useDialogFocus';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import PetlyIcon from '../../../../components/PetlyIcon';
import Feedback from '../../../../components/Feedback';
import PrivateDjangoImage from '../../../../components/PrivateDjangoImage';
import { django, json, errorMessage } from '../../../../services/http';
import { observarAvisos } from '../../../../services/avisosEnVivo';
import { INTERVALO_AVISOS_MS } from '../../../../services/notificacionesApi';
import type { Shelter, Page } from '../../../../services/types';
import CamposInstitucion from '../../../albergue/perfil/CamposInstitucion';
import SelectorImagen from '../../../albergue/perfil/pages/SelectorImagen';
import { institucionVacia } from '../../../albergue/perfil/datosInstitucion';
import { rutaRevisionAlta } from '../../../albergue/perfil/altaAlbergue';
import '../../../albergue/perfil/ficha-veterinaria.css';
import './albergues-admin.css';

interface Account {
  id: number;
  correo: string;
  asignada: boolean;
}
const { foto_url: _fotoUrl, ...institucionSinFoto } = institucionVacia;
const initial = {
  ...institucionSinFoto,
  propietario_spring_id: '',
  activo: true,
};
const limiteFoto = 5;
const esquemaFoto = z.object({
  foto_perfil: z.file().min(1, 'El archivo está vacío.')
    .max(limiteFoto * 1024 * 1024, 'La foto debe pesar como máximo 5 MB.')
    .refine(foto => !foto.type || ['image/jpeg', 'image/png'].includes(foto.type), 'Selecciona una foto JPEG o PNG.')
    .nullable(),
});

export default function AlberguesAdminPage() {
  const [items, setItems] = useState<Shelter[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [page, setPage] = useState(1);
  const [next, setNext] = useState(false);
  const [total, setTotal] = useState(0);
  const [registeredTotal, setRegisteredTotal] = useState(0);
  const [pendientesAlta, setPendientesAlta] = useState(0);
  const [listError, setListError] = useState('');
  const [accountsError, setAccountsError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [fotoActual, setFotoActual] = useState<Pick<Shelter, 'foto_perfil_url' | 'foto_url'> | null>(null);
  const { control, handleSubmit, reset } = useForm<z.infer<typeof esquemaFoto>>({
    resolver: zodResolver(esquemaFoto),
    defaultValues: { foto_perfil: null },
    mode: 'onChange',
  });
  const { field: foto, fieldState: estadoFoto } = useController({ name: 'foto_perfil', control });
  const enviando = useRef(false);
  const [detail, setDetail] = useState<Shelter | null>(null);
  const [deleting, setDeleting] = useState<Shelter | null>(null);
  useDialogFocus(detail !== null || deleting !== null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const formHeading = useRef<HTMLHeadingElement>(null);
  const formTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let consulta: AbortController | undefined;
    function actualizar() {
      if (document.hidden) return;
      consulta?.abort();
      const controller = new AbortController();
      consulta = controller;
      void django<{ pendientes: number }>('/api/albergues/solicitudes-alta/pendientes/', { signal: controller.signal })
        .then(({ pendientes }) => {
          if (!controller.signal.aborted && Number.isSafeInteger(pendientes) && pendientes >= 0) setPendientesAlta(pendientes);
        })
        .catch(() => { /* Conserva el conteo previo si falla la consulta. */ });
    }
    const dejarDeObservar = observarAvisos(actualizar);
    const interval = window.setInterval(actualizar, INTERVALO_AVISOS_MS);
    document.addEventListener('visibilitychange', actualizar);
    actualizar();
    return () => {
      consulta?.abort();
      dejarDeObservar();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', actualizar);
    };
  }, []);
  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy(true);
    setListError('');
    try {
      const listRequest = django<Page<Shelter>>(
        `/api/albergues/?page=${page}&search=${encodeURIComponent(query)}`, { signal }
      );
      const allSheltersRequest = query
        ? django<Page<Shelter>>('/api/albergues/?page=1&search=', { signal })
        : listRequest;
      const [lista, propietarios, conteo] = await Promise.allSettled([
        listRequest,
        django<Account[]>('/api/albergues/cuentas-disponibles/', { signal }),
        allSheltersRequest,
      ]);
      if (signal?.aborted) return;
      if (propietarios.status === 'fulfilled') {
        setAccounts(propietarios.value);
        setAccountsError('');
      } else {
        setAccountsError(errorMessage(propietarios.reason));
      }
      if (lista.status === 'rejected') throw lista.reason;
      const data = lista.value;
      setItems(data.results);
      setNext(data.next !== null);
      setTotal(data.count);
      if (conteo.status === 'fulfilled') setRegisteredTotal(conteo.value.count);
      setReady(true);
    } catch (e) {
      if (!signal?.aborted) setListError(errorMessage(e));
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [page, query]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  useEffect(() => {
    if (open) formHeading.current?.focus();
  }, [open, editing]);
  useEffect(() => {
    if (!detail) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setDetail(null);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [detail]);
  useEffect(() => {
    if (!deleting) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) setDeleting(null);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [busy, deleting]);
  function cancelForm() {
    setOpen(false);
    formTrigger.current?.focus();
  }
  function create(trigger: HTMLButtonElement) {
    formTrigger.current = trigger;
    setEditing(null);
    setDraft(initial);
    setFotoActual(null);
    reset();
    setOpen(true);
    setSuccess('');
    setError('');
  }
  function edit(s: Shelter, trigger: HTMLButtonElement) {
    formTrigger.current = trigger;
    setEditing(s.id);
    setFotoActual({ foto_perfil_url: s.foto_perfil_url, foto_url: s.foto_url });
    reset();
    setDraft({
      nombre: s.nombre,
      direccion: s.direccion,
      descripcion: s.descripcion,
      telefono: s.telefono,
      email: s.email,
      sitio_web: s.sitio_web,
      horario_atencion: s.horario_atencion,
      capacidad_maxima: s.capacidad_maxima,
      responsable_nombre: s.responsable_nombre,
      responsable_email: s.responsable_email,
      responsable_telefono: s.responsable_telefono,
      propietario_spring_id:
        s.propietario_spring_id === null ? '' : String(s.propietario_spring_id),
      activo: s.activo,
    });
    setOpen(true);
    setError('');
    setSuccess('');
  }
  async function save({ foto_perfil }: z.infer<typeof esquemaFoto>) {
    if (enviando.current) return;
    enviando.current = true;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const { propietario_spring_id, ...fields } = draft;
      const datos = editing
        ? fields
        : { ...fields, propietario_spring_id: Number(propietario_spring_id) };
      let body: FormData | string;
      if (foto_perfil) {
        const formulario = new FormData();
        for (const [campo, valor] of Object.entries(datos)) formulario.append(campo, String(valor));
        formulario.append('foto_perfil', foto_perfil);
        body = formulario;
      } else {
        body = json(datos);
      }
      await django(editing ? `/api/albergues/${editing}/` : '/api/albergues/', {
        method: editing ? 'PATCH' : 'POST',
        body,
      });
      setOpen(false);
      setSuccess(
        editing ? 'Albergue actualizado.' : 'Albergue registrado y vinculado a su propietario.'
      );
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      enviando.current = false;
      setBusy(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(true);
    setError('');
    try {
      await django(`/api/albergues/${deleting.id}/`, { method: 'DELETE' });
      setDeleting(null);
      setSuccess('Albergue eliminado correctamente');
      if (items.length === 1 && page > 1) setPage(p => p - 1);
      else await load();
    } catch (e) {
      setDeleting(null);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="admin-shelters">
      <AdminSectionHeader
        label="Administración Petly"
        title="Albergues y responsables"
        description="Organiza los refugios que dan una nueva oportunidad a cada mascota."
        icon="home"
        actions={<Link className="admin-shelters__review" to={rutaRevisionAlta}
          aria-description={pendientesAlta > 0 ? `${pendientesAlta} ${pendientesAlta === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'}` : undefined}>
          <PetlyIcon name="clipboard" /> Revisar solicitudes de alta
          {pendientesAlta > 0 && <span className="admin-shelters__review-count" aria-hidden="true">
            {pendientesAlta > 99 ? '99+' : pendientesAlta}
          </span>}
          <PetlyIcon name="right" />
        </Link>}
      />

      <div className="admin-shelters__overview">
        <dl className="admin-shelters__metrics">
          <div>
            <dt><span className="admin-shelters__icon" aria-hidden="true"><PetlyIcon name="home" /></span>Albergues registrados</dt>
            <dd>{ready ? registeredTotal.toLocaleString('es-PE') : '—'}</dd>
          </div>
          <div>
            <dt><span className="admin-shelters__icon" aria-hidden="true"><PetlyIcon name="users" /></span>Responsables vinculados</dt>
            <dd>{ready && !accountsError ? accounts.filter(account => account.asignada).length.toLocaleString('es-PE') : '—'}</dd>
          </div>
        </dl>
        <button type="button" className="admin-shelters__create" disabled={!ready || busy || !!accountsError}
          aria-controls={open && editing === null ? 'admin-shelters-form' : undefined} aria-expanded={open && editing === null} onClick={event => create(event.currentTarget)}>
          <span aria-hidden="true">+</span> Registrar albergue
        </button>
      </div>

      <form className="admin-shelters__search" aria-labelledby="shelter-search-title" onSubmit={event => {
        event.preventDefault();
        const term = search.trim();
        if (page === 1 && query === term) void load();
        else {
          setPage(1);
          setQuery(term);
        }
      }}>
        <h2 id="shelter-search-title"><PetlyIcon name="search" /> Buscar albergues</h2>
        <label>
          <span className="visually-hidden">Nombre del albergue o responsable</span>
          <input type="search" placeholder="Nombre del albergue o responsable" value={search}
            onChange={event => setSearch(event.target.value)} maxLength={120} />
        </label>
        <div className="admin-shelters__search-actions">
          <button type="submit" disabled={busy}><PetlyIcon name="search" /> Buscar</button>
          <button className="secondary" type="button" disabled={busy} onClick={() => void load()}>
            <PetlyIcon name="refresh" /> Actualizar lista
          </button>
        </div>
      </form>
      {accountsError && !listError && (
        <Feedback error={'No se pudieron cargar las cuentas propietarias. Usa «Actualizar lista» para reintentar.'} />
      )}

      {success === 'Albergue eliminado correctamente' && (
        <div className="shelter-success" role="status">
          <PetlyIcon name="check" />
          <div>
            <h2>Albergue eliminado correctamente</h2>
            <p>La cuenta del propietario se conserva.</p>
          </div>
        </div>
      )}
      <Feedback error={error} success={success === 'Albergue eliminado correctamente' ? undefined : success} />
      {open && (
        <section id="admin-shelters-form" className="card admin-form" aria-label="Formulario de albergue">
          <div className="admin-intro">
            <h2 ref={formHeading} tabIndex={-1}>{editing ? 'Editar albergue' : 'Registrar albergue'}</h2>
            <button className="secondary" disabled={busy} onClick={cancelForm}>
              Cancelar
            </button>
          </div>
          <form onSubmit={handleSubmit(save)}>
            <fieldset disabled={busy}>
              <h3>Cuenta e información institucional</h3>
              <label>
                Cuenta propietaria ALBERGUE
                <select
                  aria-label="Cuenta propietaria ALBERGUE"
                  required
                  disabled={editing !== null}
                  value={draft.propietario_spring_id}
                  onChange={e => setDraft({ ...draft, propietario_spring_id: e.target.value })}
                >
                  <option value="">Selecciona una cuenta existente</option>
                  {accounts
                    .filter(a => !a.asignada || String(a.id) === draft.propietario_spring_id)
                    .map(a => (
                      <option key={a.id} value={a.id}>
                        {a.correo}
                      </option>
                    ))}
                </select>
              </label>
              <p className="muted">
                Selecciona una cuenta existente del responsable. Cada cuenta ALBERGUE administra una
                institución.
              </p>
              <CamposInstitucion datos={draft} onChange={datos => setDraft(actual => ({ ...actual, ...datos }))} />
              <fieldset className="admin-shelters__photo">
                <legend><PetlyIcon name="upload" /> Fotografía</legend>
                <SelectorImagen key={editing ?? 'nuevo'} title="Subir foto del albergue" file={foto.value} maxMb={limiteFoto}
                  removeLabel="Quitar selección" error={estadoFoto.error?.message}
                  inputRef={foto.ref} onSelect={foto.onChange} onRemove={() => foto.onChange(null)} />
                {!foto.value && (fotoActual?.foto_perfil_url || fotoActual?.foto_url) && (
                  <div className="pet-vet-preview">
                    {fotoActual.foto_perfil_url
                      ? <PrivateDjangoImage src={fotoActual.foto_perfil_url} alt="Foto actual del albergue" />
                      : <img src={fotoActual.foto_url} alt="Foto actual del albergue" referrerPolicy="no-referrer" />}
                  </div>
                )}
              </fieldset>
              <label>
                <input
                  type="checkbox"
                  checked={draft.activo}
                  onChange={e => setDraft({ ...draft, activo: e.target.checked })}
                />{' '}
                Albergue activo y visible en el catálogo
              </label>
              <button>
                {busy ? 'Guardando…' : editing ? 'Guardar albergue' : 'Crear albergue'}
              </button>
            </fieldset>
          </form>
        </section>
      )}
      <section className="admin-shelters__list" aria-labelledby="shelter-list-title" aria-busy={busy}>
        <header>
          <h2 id="shelter-list-title"><PetlyIcon name="home" /> Albergues registrados</h2>
          {ready && !busy && !listError && <span className="admin-shelters__count" role="status">
            {total.toLocaleString('es-PE')} {total === 1 ? 'registro' : 'registros'}
          </span>}
        </header>

        {busy ? <p role="status" className="admin-shelters__empty">Cargando albergues…</p>
          : listError ? <div className="admin-shelters__empty">
            <Feedback error={'No se pudo cargar la lista de albergues. ' + listError} />
            <button className="secondary" type="button" onClick={() => void load()}>Reintentar</button>
          </div>
          : items.length ? <div className="admin-shelters__rows">
            {items.map(s => <article key={s.id} className="admin-shelters__row" aria-labelledby={'admin-shelter-' + s.id}>
              <div className="admin-shelters__identity">
                <span className="admin-shelters__icon"><PetlyIcon name="home" /></span>
                <div>
                  <span className="admin-shelters__status" data-activo={s.activo}>{s.activo ? 'Activo' : 'Inactivo'}</span>
                  <h3 id={'admin-shelter-' + s.id}>{s.nombre}</h3>
                  <p><span>Ubicación</span> {s.direccion?.trim() || 'Sin indicar'}</p>
                </div>
              </div>
              <dl className="admin-shelters__data">
                <div><dt><PetlyIcon name="paw" /> Capacidad</dt><dd>
                  {s.capacidad_maxima == null ? 'Sin indicar' : s.capacidad_maxima + (s.capacidad_maxima === 1 ? ' mascota' : ' mascotas')}
                </dd></div>
                <div><dt><PetlyIcon name="users" /> Responsable</dt><dd>{s.responsable_nombre?.trim() || 'Sin indicar'}</dd></div>
                <div><dt><PetlyIcon name="file" /> Información institucional</dt><dd>{s.descripcion?.trim() || 'Información pendiente'}</dd></div>
                <div><dt><PetlyIcon name="identity" /> Cuenta propietaria</dt><dd>{s.propietario_correo?.trim() || 'Sin indicar'}</dd></div>
              </dl>
              <div className="admin-shelters__row-actions">
                <button type="button" className="secondary" onClick={() => setDetail(s)}>Ver</button>
                <button type="button" className="secondary" onClick={event => edit(s, event.currentTarget)}>Editar</button>
                <button type="button" className="danger" onClick={() => setDeleting(s)}>Eliminar</button>
              </div>
            </article>)}
          </div>
          : <div className="admin-shelters__empty">
            <h3>{query ? 'No encontramos albergues con esa búsqueda' : 'Aún no hay albergues registrados'}</h3>
            <p>{query ? 'Prueba con otro nombre de albergue o responsable.' : 'Los albergues registrados aparecerán aquí.'}</p>
          </div>}

        {ready && <nav className="admin-shelters__pagination" aria-label="Páginas de albergues">
          <button type="button" className="secondary" disabled={busy || !!listError || page === 1} onClick={() => setPage(v => v - 1)}>
            <PetlyIcon name="left" /> Anterior
          </button>
          <span>Página {page}</span>
          <button type="button" className="secondary" disabled={busy || !!listError || !next} onClick={() => setPage(v => v + 1)}>
            Siguiente <PetlyIcon name="right" />
          </button>
        </nav>}
      </section>
      {detail && (
        <div className="shelter-detail-backdrop">
          <section
            className="shelter-detail-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shelter-detail-title"
          >
            <h2 id="shelter-detail-title">{detail.nombre}</h2>
            <p>{detail.descripcion || 'Sin descripción institucional.'}</p>
            <dl>
              <dt>Dirección</dt>
              <dd>{detail.direccion}</dd>
              <dt>Contacto</dt>
              <dd>
                {detail.telefono || 'Sin teléfono'} · {detail.email || 'Sin correo'}
              </dd>
              <dt>Responsable</dt>
              <dd>
                {detail.responsable_nombre || 'Sin indicar'} ·{' '}
                {detail.responsable_telefono || 'Sin teléfono'} ·{' '}
                {detail.responsable_email || 'Sin correo'}
              </dd>
              <dt>Horario</dt>
              <dd>{detail.horario_atencion || 'Sin indicar'}</dd>
              <dt>Infraestructura</dt>
              <dd>
                {detail.infraestructura.map(i => i.nombre).join(', ') || 'Sin áreas registradas'}
              </dd>
            </dl>
            <button onClick={() => setDetail(null)}>Cerrar detalle</button>
          </section>
        </div>
      )}
      {deleting && (
        <div className="shelter-delete-backdrop">
          <section
            className="shelter-delete-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shelter-delete-title"
          >
            <h2 id="shelter-delete-title">¿Eliminar {deleting.nombre}?</h2>
            <p>
              Se eliminarán sus datos institucionales y áreas. La cuenta del propietario se conserva.
              Si tiene mascotas, primero debes gestionarlas o desactivar el albergue.
            </p>
            <div className="actions">
              <button className="danger" disabled={busy} onClick={() => void remove()}>
                {busy ? 'Eliminando…' : 'Confirmar eliminación'}
              </button>
              <button className="secondary" disabled={busy} onClick={() => setDeleting(null)}>
                Conservar albergue
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
