import { useCallback, useEffect, useMemo, useState } from 'react';
import Feedback from '../../../../components/Feedback';
import PetlyIcon, { type PetlyIconName } from '../../../../components/PetlyIcon';
import { errorMessage, json, spring } from '../../../../services/http';
import { getSession, type Role } from '../../../../services/session';
import { useDialogFocus } from '../../../../services/useDialogFocus';
import './roles-usuarios.css';

type UsuarioAdmin = {
  id: number;
  username: string | null;
  correo: string;
  nombres: string | null;
  apellidos: string | null;
  rol: Role;
  creadoEn: string | null;
  cuentaSuspendida: boolean;
  motivoSuspension: string | null;
  suspendidaEn: string | null;
  suspensionHasta: string | null;
  suspendidaPorId: number | null;
};

const ROLES: Role[] = ['ADOPTANTE', 'ALBERGUE', 'ADMIN'];
const ETIQUETAS: Record<Role, string> = {
  ADOPTANTE: 'Adoptante',
  ALBERGUE: 'Albergue',
  ADMIN: 'Administrador',
};
const ICONOS_ROL: Record<Role, PetlyIconName> = { ADOPTANTE: 'paw', ALBERGUE: 'home', ADMIN: 'shield' };

function AccionesCuenta({ usuario, deshabilitada, suspender }: {
  usuario: UsuarioAdmin;
  deshabilitada: boolean;
  suspender: () => void;
}) {
  return (
    <details className="admin-user-roles__actions"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.preventDefault();
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }}>
      <summary className="button secondary" aria-label={`Acciones para ${usuario.correo}`}>
        <span aria-hidden="true">⋯</span>
      </summary>
      <div className="admin-user-roles__actions-panel">
        <button type="button" className="admin-user-roles__danger" disabled={deshabilitada} onClick={event => {
          const menu = event.currentTarget.closest('details');
          if (menu) {
            menu.open = false;
            menu.querySelector('summary')?.focus();
          }
          suspender();
        }}>
          {usuario.cuentaSuspendida ? 'Cuenta suspendida' : 'Suspender cuenta'}
        </button>
      </div>
    </details>
  );
}

export default function RolesUsuariosPage() {
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [roles, setRoles] = useState<Record<number, Role>>({});
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardandoId, setGuardandoId] = useState<number | null>(null);
  const [pendiente, setPendiente] = useState<UsuarioAdmin | null>(null);
  const [motivoRol, setMotivoRol] = useState('');
  const [suspensionPendiente, setSuspensionPendiente] = useState<UsuarioAdmin | null>(null);
  const [motivoSuspension, setMotivoSuspension] = useState('');
  const [hastaSuspension, setHastaSuspension] = useState('');
  const [suspendiendoId, setSuspendiendoId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const miId = Number(getSession()?.identity.id);
  const cerrandoRol = () => {
    if (!pendiente || guardandoId !== null) return;
    setRoles(actuales => ({ ...actuales, [pendiente.id]: pendiente.rol }));
    setPendiente(null);
    setError('');
    requestAnimationFrame(() => document.getElementById(`rol-${pendiente.id}`)?.focus());
  };
  useDialogFocus(pendiente !== null, cerrandoRol);
  useDialogFocus(suspensionPendiente !== null, () => {
    if (suspendiendoId === null) {
      setSuspensionPendiente(null);
      setMotivoSuspension('');
      setHastaSuspension('');
      setError('');
    }
  });

  const cargar = useCallback(async (signal?: AbortSignal) => {
    setCargando(true);
    setError('');
    try {
      const resultado = await spring<UsuarioAdmin[]>('/api/admin/usuarios', { signal });
      if (signal?.aborted) return;
      setUsuarios(resultado);
      setRoles(Object.fromEntries(resultado.map(usuario => [usuario.id, usuario.rol])));
    } catch (causa) {
      if (!signal?.aborted) setError(errorMessage(causa));
    } finally {
      if (!signal?.aborted) setCargando(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void cargar(controller.signal);
    return () => controller.abort();
  }, [cargar]);

  const filtrados = useMemo(() => {
    const consulta = busqueda.trim().toLocaleLowerCase('es-PE');
    if (!consulta) return usuarios;
    return usuarios.filter(usuario => [
      usuario.username,
      usuario.correo,
      [usuario.nombres, usuario.apellidos].filter(Boolean).join(' '),
      usuario.rol,
      ETIQUETAS[usuario.rol],
    ].some(valor => valor?.toLocaleLowerCase('es-PE').includes(consulta)));
  }, [busqueda, usuarios]);

  async function guardar(usuario: UsuarioAdmin) {
    const nuevoRol = roles[usuario.id];
    const motivo = motivoRol.trim();
    if (!nuevoRol || nuevoRol === usuario.rol || !motivo || guardandoId !== null || suspendiendoId !== null) return;
    setGuardandoId(usuario.id);
    setError('');
    setMensaje('');
    try {
      const actualizado = await spring<UsuarioAdmin>(`/api/admin/usuarios/${usuario.id}/rol`, {
        method: 'PATCH',
        body: json({ rol: nuevoRol, motivo }),
      });
      setUsuarios(actuales => actuales.map(item => item.id === actualizado.id ? actualizado : item));
      setRoles(actuales => ({ ...actuales, [actualizado.id]: actualizado.rol }));
      setMensaje(`El rol de ${actualizado.correo} se actualizó. La cuenta deberá iniciar sesión nuevamente.`);
      setPendiente(null);
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      setGuardandoId(null);
    }
  }

  async function suspender(usuario: UsuarioAdmin) {
    const motivo = motivoSuspension.trim();
    if (!motivo || motivo.length > 500 || suspendiendoId !== null || guardandoId !== null) return;
    if (hastaSuspension && new Date(hastaSuspension).getTime() <= Date.now()) {
      setError('La fecha de vencimiento debe ser futura.');
      return;
    }

    setSuspendiendoId(usuario.id);
    setError('');
    setMensaje('');
    try {
      const actualizado = await spring<UsuarioAdmin>(`/api/admin/usuarios/${usuario.id}/suspension`, {
        method: 'PATCH',
        body: json({ motivo, hasta: hastaSuspension || null }),
      });
      setUsuarios(actuales => actuales.map(item => item.id === actualizado.id ? actualizado : item));
      setMensaje(`La cuenta ${actualizado.correo} quedó suspendida y sus sesiones fueron cerradas.`);
      setSuspensionPendiente(null);
      setMotivoSuspension('');
      setHastaSuspension('');
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      setSuspendiendoId(null);
    }
  }

  return <div className="admin-user-roles">
    <header className="admin-user-roles__heading">
      <div className="admin-user-roles__intro">
        <p className="eyebrow">Administración · Accesos</p>
        <h1><span className="admin-user-roles__shield"><PetlyIcon name="shield" /></span>Roles y cuentas</h1>
        <p className="muted">Consulta las cuentas Petly y administra el rol que define sus permisos.</p>
      </div>
      <img className="admin-user-roles__hero-image" src="/images/admin-inicio-adopciones.png" width="2172" height="724" alt="" />
    </header>

    <Feedback error={pendiente || suspensionPendiente ? '' : error} success={mensaje} />
    <section className="card admin-user-roles__panel" aria-labelledby="roles-cuentas-titulo">
      <div className="admin-user-roles__notice">
        <span className="admin-user-roles__info" aria-hidden="true">i</span>
        <div>
          <h2 id="roles-cuentas-titulo">Cuentas registradas</h2>
          <p className="muted">Los cambios de rol cierran las sesiones activas de esa cuenta.</p>
        </div>
      </div>

      <div className="admin-user-roles__toolbar">
        <button type="button" onClick={() => void cargar()} disabled={cargando || guardandoId !== null || suspendiendoId !== null}>
          <PetlyIcon name="refresh" /> Actualizar lista
        </button>
        <label className="admin-user-roles__search">
          <span className="visually-hidden">Buscar por correo, nombre o rol</span>
          <PetlyIcon name="search" />
          <input type="search" value={busqueda} onChange={event => setBusqueda(event.target.value)}
            placeholder="Correo, nombre o rol" />
        </label>
      </div>

      {cargando ? <p role="status">Cargando cuentas…</p> : error && usuarios.length === 0 ? null
        : filtrados.length === 0 ? <p className="admin-user-roles__empty" role="status">
          {busqueda.trim() ? 'No hay cuentas que coincidan con la búsqueda.' : 'Aún no hay cuentas registradas.'}
        </p>
          : <div className="admin-user-roles__table-wrap">
            <table className="admin-user-roles__table" role="table" aria-labelledby="roles-cuentas-titulo">
              <thead role="rowgroup"><tr role="row">
                <th role="columnheader" scope="col">Cuenta</th>
                <th role="columnheader" scope="col">Nombre</th>
                <th role="columnheader" scope="col">Rol actual</th>
                <th role="columnheader" scope="col">Cambiar rol</th>
                <th role="columnheader" scope="col">Estado de cuenta</th>
                <th role="columnheader" scope="col">Acciones</th>
              </tr></thead>
              <tbody role="rowgroup">{filtrados.map(usuario => {
                const seleccionado = roles[usuario.id] ?? usuario.rol;
                const propio = usuario.id === miId;
                const cambiado = seleccionado !== usuario.rol;
                return <tr key={usuario.id} role="row">
                  <td role="cell" className="admin-user-roles__account-cell">
                    <div className="admin-user-roles__account">
                      <span className="admin-user-roles__avatar"><PetlyIcon name={ICONOS_ROL[usuario.rol]} /></span>
                      <div>
                        <strong>{usuario.correo}</strong>
                        {usuario.username && <small>@{usuario.username}</small>}
                      </div>
                    </div>
                  </td>
                  <td role="cell" data-label="Nombre">{[usuario.nombres, usuario.apellidos].filter(Boolean).join(' ') || '—'}</td>
                  <td role="cell" data-label="Rol actual"><span className={`admin-user-roles__badge admin-user-roles__badge--${usuario.rol.toLowerCase()}`}>
                    <PetlyIcon name={ICONOS_ROL[usuario.rol]} /> {ETIQUETAS[usuario.rol]}
                  </span></td>
                  <td role="cell" data-label="Cambiar rol">
                    <label className="visually-hidden" htmlFor={`rol-${usuario.id}`}>Nuevo rol para {usuario.correo}</label>
                    <select
                      id={`rol-${usuario.id}`}
                      value={seleccionado}
                      disabled={propio || guardandoId !== null}
                      onChange={event => setRoles(actuales => ({ ...actuales, [usuario.id]: event.target.value as Role }))}
                    >{ROLES.filter(rol => rol !== 'ADMIN' || usuario.rol === 'ADMIN')
                      .map(rol => <option key={rol} value={rol}>{ETIQUETAS[rol]}</option>)}</select>
                  </td>
                  <td role="cell" data-label="Estado de cuenta">
                    <span className={`admin-user-roles__badge ${usuario.cuentaSuspendida ? 'admin-user-roles__badge--suspendida' : 'admin-user-roles__badge--activa'}`}>
                      {usuario.cuentaSuspendida ? 'Suspendida' : 'Activa'}
                    </span>
                    {usuario.cuentaSuspendida && usuario.motivoSuspension && <small className="admin-user-roles__suspension-detail">
                      {usuario.motivoSuspension} · {usuario.suspensionHasta
                        ? `Hasta ${new Date(usuario.suspensionHasta).toLocaleString('es-PE')}`
                        : 'Sin vencimiento'}
                    </small>}
                  </td>
                  <td role="cell" className="admin-user-roles__controls-cell">
                    <div className="admin-user-roles__controls">
                      <button type="button" className="button"
                        disabled={!cambiado || propio || guardandoId !== null || suspendiendoId !== null}
                        onClick={() => { setError(''); setMotivoRol(''); setPendiente(usuario); }}
                      >Guardar rol</button>
                      <AccionesCuenta usuario={usuario}
                        deshabilitada={propio || usuario.cuentaSuspendida || guardandoId !== null || suspendiendoId !== null}
                        suspender={() => { setError(''); setMotivoSuspension(''); setHastaSuspension(''); setSuspensionPendiente(usuario); }} />
                    </div>
                  </td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
      {!cargando && usuarios.length > 0 && <p className="admin-user-roles__count" aria-live="polite">
        {filtrados.length} de {usuarios.length} cuentas
      </p>}
    </section>
    {pendiente && <div className="admin-user-roles__overlay">
      <section
        className="card admin-user-roles__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-cambio-rol-titulo"
        aria-describedby="confirmar-cambio-rol-detalle"
      >
        <p className="eyebrow">Confirmar permisos</p>
        <h2 id="confirmar-cambio-rol-titulo">¿Cambiar el rol de esta cuenta?</h2>
        <p id="confirmar-cambio-rol-detalle">
          <strong>{pendiente.correo}</strong> pasará de <strong>{ETIQUETAS[pendiente.rol]}</strong> a{' '}
          <strong>{ETIQUETAS[roles[pendiente.id] ?? pendiente.rol]}</strong>. El cambio se sincronizará con Django
          y revocará las sesiones activas de la cuenta.
        </p>
        <p className="muted">El cambio manual se usa para correcciones excepcionales.</p>
        <label className="admin-user-roles__dialog-field">
          Motivo del cambio (obligatorio)
          <textarea value={motivoRol} onChange={event => setMotivoRol(event.target.value)}
            disabled={guardandoId !== null} maxLength={500} />
        </label>
        {error && <p className="feedback error" role="alert">{error}</p>}
        <div className="admin-user-roles__dialog-actions">
          <button
            type="button"
            className="secondary"
            disabled={guardandoId !== null}
            onClick={cerrandoRol}
          >Cancelar</button>
          <button
            type="button"
            className="button"
            disabled={guardandoId !== null || !motivoRol.trim()}
            onClick={() => void guardar(pendiente)}
          >{guardandoId === pendiente.id ? 'Aplicando cambio…' : 'Confirmar cambio'}</button>
        </div>
      </section>
    </div>}
    {suspensionPendiente && <div className="admin-user-roles__overlay">
      <section
        className="card admin-user-roles__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-suspension-titulo"
        aria-describedby="confirmar-suspension-detalle"
      >
        <p className="eyebrow">Seguridad de la plataforma</p>
        <h2 id="confirmar-suspension-titulo">Suspender cuenta</h2>
        <p id="confirmar-suspension-detalle">
          La cuenta <strong>{suspensionPendiente.correo}</strong> perderá acceso y sus sesiones activas se cerrarán.
          Si dejas la fecha vacía, la suspensión no tendrá vencimiento.
        </p>
        <label className="admin-user-roles__dialog-field" htmlFor="motivo-suspension">Motivo (obligatorio)
          <textarea
            id="motivo-suspension"
            value={motivoSuspension}
            maxLength={500}
            rows={4}
            required
            onChange={event => setMotivoSuspension(event.target.value)}
            placeholder="Describe por qué se restringe esta cuenta"
          />
          <small>{motivoSuspension.length}/500 caracteres</small>
        </label>
        <label className="admin-user-roles__dialog-field" htmlFor="hasta-suspension">Vigencia (opcional)
          <input
            id="hasta-suspension"
            type="datetime-local"
            value={hastaSuspension}
            onChange={event => setHastaSuspension(event.target.value)}
          />
        </label>
        {error && <p className="feedback error" role="alert">{error}</p>}
        <div className="admin-user-roles__dialog-actions">
          <button
            type="button"
            className="secondary"
            disabled={suspendiendoId !== null}
            onClick={() => { setSuspensionPendiente(null); setMotivoSuspension(''); setHastaSuspension(''); setError(''); }}
          >Cancelar</button>
          <button
            type="button"
            className="button admin-user-roles__danger"
            disabled={suspendiendoId !== null || !motivoSuspension.trim() || motivoSuspension.length > 500}
            onClick={() => void suspender(suspensionPendiente)}
          >{suspendiendoId === suspensionPendiente.id ? 'Aplicando suspensión…' : 'Confirmar suspensión'}</button>
        </div>
      </section>
    </div>}
  </div>;
}
