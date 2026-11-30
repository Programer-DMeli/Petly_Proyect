import AdminSectionHeader from '../../../../components/AdminSectionHeader';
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
  cuentaEliminada: boolean;
  cuentaSuspendida: boolean;
};

const ROLES: Role[] = ['ADOPTANTE', 'ALBERGUE', 'ADMIN'];
const ETIQUETAS: Record<Role, string> = {
  ADOPTANTE: 'Adoptante',
  ALBERGUE: 'Albergue',
  ADMIN: 'Administrador',
};
const ICONOS_ROL: Record<Role, PetlyIconName> = { ADOPTANTE: 'paw', ALBERGUE: 'home', ADMIN: 'shield' };

export default function RolesUsuariosPage() {
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [roles, setRoles] = useState<Record<number, Role>>({});
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardandoId, setGuardandoId] = useState<number | null>(null);
  const [pendiente, setPendiente] = useState<UsuarioAdmin | null>(null);
  const [motivoRol, setMotivoRol] = useState('');
  const [estadoPendiente, setEstadoPendiente] = useState<UsuarioAdmin | null>(null);
  const [motivoSuspension, setMotivoSuspension] = useState('');
  const [hastaSuspension, setHastaSuspension] = useState('');
  const [cambiandoEstadoId, setCambiandoEstadoId] = useState<number | null>(null);
  const [bajaPendiente, setBajaPendiente] = useState<UsuarioAdmin | null>(null);
  const [dandoDeBaja, setDandoDeBaja] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const miId = Number(getSession()?.identity.id);
  const operacionEnCurso = guardandoId !== null || cambiandoEstadoId !== null || dandoDeBaja;
  const cerrarBaja = () => {
    if (dandoDeBaja) return;
    setBajaPendiente(null);
    setError('');
  };
  useDialogFocus(bajaPendiente !== null, cerrarBaja);
  const cerrandoRol = () => {
    if (!pendiente || guardandoId !== null) return;
    setRoles(actuales => ({ ...actuales, [pendiente.id]: pendiente.rol }));
    setPendiente(null);
    setError('');
    requestAnimationFrame(() => document.getElementById(`rol-${pendiente.id}`)?.focus());
  };
  useDialogFocus(pendiente !== null, cerrandoRol);
  useDialogFocus(estadoPendiente !== null, () => {
    if (cambiandoEstadoId === null) {
      setEstadoPendiente(null);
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

  const cuentasVisibles = useMemo(
    () => usuarios.filter(usuario => !usuario.cuentaEliminada),
    [usuarios],
  );

  const filtrados = useMemo(() => {
    const consulta = busqueda.trim().toLocaleLowerCase('es-PE');
    if (!consulta) return cuentasVisibles;
    return cuentasVisibles.filter(usuario => [
      usuario.username,
      usuario.correo,
      [usuario.nombres, usuario.apellidos].filter(Boolean).join(' '),
      usuario.rol,
      ETIQUETAS[usuario.rol],
    ].some(valor => valor?.toLocaleLowerCase('es-PE').includes(consulta)));
  }, [busqueda, cuentasVisibles]);

  async function guardar(usuario: UsuarioAdmin) {
    const nuevoRol = roles[usuario.id];
    const motivo = motivoRol.trim();
    if (!nuevoRol || nuevoRol === usuario.rol || !motivo || operacionEnCurso) return;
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

  function abrirCambioEstado(usuario: UsuarioAdmin) {
    setError('');
    setMotivoSuspension('');
    setHastaSuspension('');
    setEstadoPendiente(usuario);
  }

  async function guardarEstado(usuario: UsuarioAdmin) {
    if (operacionEnCurso) return;
    const reactivar = usuario.cuentaSuspendida;
    const motivo = motivoSuspension.trim();
    if (!reactivar && (!motivo || motivo.length > 500)) return;
    if (!reactivar && hastaSuspension && new Date(hastaSuspension).getTime() <= Date.now()) {
      setError('La fecha de vencimiento debe ser futura.');
      return;
    }

    setCambiandoEstadoId(usuario.id);
    setError('');
    setMensaje('');
    try {
      const operacion = reactivar ? 'reactivacion' : 'suspension';
      const actualizado = await spring<UsuarioAdmin>(`/api/admin/usuarios/${usuario.id}/${operacion}`, {
        method: 'PATCH',
        body: reactivar ? undefined : json({ motivo, hasta: hastaSuspension || null }),
      });
      setUsuarios(actuales => actuales.map(item => item.id === actualizado.id ? actualizado : item));
      setMensaje(reactivar
        ? `La cuenta ${actualizado.correo} se reactivó y puede volver a iniciar sesión.`
        : `La cuenta ${actualizado.correo} quedó suspendida y sus sesiones fueron cerradas.`);
      setEstadoPendiente(null);
      setMotivoSuspension('');
      setHastaSuspension('');
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      setCambiandoEstadoId(null);
    }
  }

  async function darDeBaja(usuario: UsuarioAdmin) {
    if (operacionEnCurso || usuario.id === miId) return;
    setDandoDeBaja(true);
    setError('');
    setMensaje('');
    try {
      await spring<void>(`/api/admin/usuarios/${usuario.id}`, { method: 'DELETE' });
      setUsuarios(actuales => actuales.filter(actual => actual.id !== usuario.id));
      setBajaPendiente(null);
      setMensaje(`La cuenta ${usuario.correo} se dio de baja y sus sesiones fueron cerradas.`);
      requestAnimationFrame(() => document.getElementById('actualizar-cuentas')?.focus());
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      setDandoDeBaja(false);
    }
  }

  const reactivando = estadoPendiente?.cuentaSuspendida;

  return <div className="admin-user-roles">
    <AdminSectionHeader
      label="Administración · Accesos"
      title="Roles y cuentas"
      description="Consulta las cuentas Petly y administra el rol que define sus permisos."
      icon="shield"
    />

    <Feedback error={pendiente || estadoPendiente || bajaPendiente ? '' : error} success={mensaje} />
    <section className="card admin-user-roles__panel" aria-labelledby="roles-cuentas-titulo">
      <div className="admin-user-roles__notice">
        <span className="admin-user-roles__info" aria-hidden="true">i</span>
        <div>
          <h2 id="roles-cuentas-titulo">Cuentas registradas</h2>
          <p className="muted">Los cambios de rol cierran las sesiones activas de esa cuenta.</p>
        </div>
      </div>

      <div className="admin-user-roles__toolbar">
        <button id="actualizar-cuentas" type="button" onClick={() => void cargar()} disabled={cargando || operacionEnCurso}>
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
                const estado = usuario.cuentaSuspendida ? 'Suspendida' : 'Activa';
                const accionesBloqueadas = propio || operacionEnCurso;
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
                    <button
                      type="button"
                      className={`admin-user-roles__estado admin-user-roles__badge admin-user-roles__badge--${usuario.cuentaSuspendida ? 'suspendida' : 'activa'}`}
                      aria-label={propio ? estado : `${estado}. ${usuario.cuentaSuspendida ? 'Reactivar cuenta' : 'Suspender cuenta'}`}
                      aria-haspopup="dialog"
                      disabled={accionesBloqueadas}
                      onClick={() => abrirCambioEstado(usuario)}
                    >{estado}</button>
                  </td>
                  <td role="cell" className="admin-user-roles__controls-cell">
                    <div className="admin-user-roles__controls">
                      <button type="button" className="button"
                        disabled={!cambiado || accionesBloqueadas}
                        onClick={() => { setError(''); setMotivoRol(''); setPendiente(usuario); }}
                      >Guardar rol</button>
                      <button type="button" className="admin-user-roles__danger admin-user-roles__delete"
                        aria-label={`Eliminar cuenta de ${usuario.correo}`}
                        title={propio ? 'Tu cuenta está protegida' : 'Eliminar cuenta'}
                        aria-haspopup="dialog"
                        disabled={accionesBloqueadas}
                        onClick={() => { setError(''); setBajaPendiente(usuario); }}>
                        <PetlyIcon name="trash" />
                      </button>
                    </div>
                  </td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
      {!cargando && cuentasVisibles.length > 0 && <p className="admin-user-roles__count" aria-live="polite">
        {filtrados.length} de {cuentasVisibles.length} cuentas registradas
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
          <strong>{ETIQUETAS[roles[pendiente.id] ?? pendiente.rol]}</strong>. Se cerrarán las sesiones activas
          de la cuenta. La persona deberá volver a iniciar sesión para usar sus nuevos permisos.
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
    {estadoPendiente && <div className="admin-user-roles__overlay">
      <section
        className="card admin-user-roles__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-suspension-titulo"
        aria-describedby="confirmar-suspension-detalle"
      >
        <p className="eyebrow">Seguridad de la plataforma</p>
        <h2 id="confirmar-suspension-titulo">{reactivando ? 'Reactivar cuenta' : 'Suspender cuenta'}</h2>
        <p id="confirmar-suspension-detalle">
          La cuenta <strong>{estadoPendiente.correo}</strong>{' '}
          {reactivando
            ? 'podrá volver a iniciar sesión.'
            : 'perderá acceso y sus sesiones activas se cerrarán. Si dejas la fecha vacía, la suspensión no tendrá vencimiento.'}
        </p>
        {!reactivando && <>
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
        </>}
        {error && <p className="feedback error" role="alert">{error}</p>}
        <div className="admin-user-roles__dialog-actions">
          <button
            type="button"
            className="secondary"
            disabled={cambiandoEstadoId !== null}
            onClick={() => { setEstadoPendiente(null); setMotivoSuspension(''); setHastaSuspension(''); setError(''); }}
          >Cancelar</button>
          <button
            type="button"
            className={reactivando ? 'button' : 'button admin-user-roles__danger'}
            disabled={cambiandoEstadoId !== null || (!reactivando && (!motivoSuspension.trim() || motivoSuspension.length > 500))}
            onClick={() => void guardarEstado(estadoPendiente)}
          >{cambiandoEstadoId !== null ? 'Guardando…' : reactivando ? 'Confirmar reactivación' : 'Confirmar suspensión'}</button>
        </div>
      </section>
    </div>}
    {bajaPendiente && <div className="admin-user-roles__overlay">
      <section
        className="card admin-user-roles__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-baja-titulo"
        aria-describedby="confirmar-baja-detalle"
      >
        <h2 id="confirmar-baja-titulo">¿Eliminar esta cuenta?</h2>
        <p id="confirmar-baja-detalle">
          La cuenta <strong>{bajaPendiente.correo}</strong> perderá el acceso y se cerrarán sus sesiones.
          Su historial se conservará.
        </p>
        {error && <p className="feedback error" role="alert">{error}</p>}
        <div className="admin-user-roles__dialog-actions">
          <button type="button" className="secondary" disabled={dandoDeBaja} onClick={cerrarBaja}>Cancelar</button>
          <button type="button" className="button admin-user-roles__danger" disabled={dandoDeBaja}
            onClick={() => void darDeBaja(bajaPendiente)}>
            {dandoDeBaja ? 'Eliminando…' : 'Eliminar cuenta'}
          </button>
        </div>
      </section>
    </div>}
  </div>;
}
