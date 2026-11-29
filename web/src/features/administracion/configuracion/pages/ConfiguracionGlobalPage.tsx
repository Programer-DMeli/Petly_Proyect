import { useCallback, useEffect, useState, type FormEvent } from 'react';
import AdminSectionHeader from '../../../../components/AdminSectionHeader';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { errorMessage } from '../../../../services/http';
import {
  actualizarConfiguracionGlobal,
  obtenerConfiguracionGlobal,
  type ConfiguracionGlobal,
} from '../../../../services/configuracionGlobal';
import './configuracion-global.css';

const ajustes = [
  {
    clave: 'maxImagenMb',
    titulo: 'Tamaño máximo por imagen (MB)',
    descripcion: 'Define el tamaño máximo permitido para las imágenes que se suben a Petly.',
    icono: 'image',
    unidad: 'MB',
    maximo: 20,
  },
  {
    clave: 'expiracionSesionDias',
    titulo: 'Duración de nuevas sesiones (días)',
    descripcion: 'Define por cuántos días se mantendrán activas las nuevas sesiones de los usuarios.',
    icono: 'calendar',
    unidad: 'días',
    maximo: 365,
  },
] as const;

type Formulario = {
  maxImagenMb: string;
  expiracionSesionDias: string;
  actualizadoEn: string;
};

function preparar(configuracion: ConfiguracionGlobal): Formulario {
  return {
    maxImagenMb: String(configuracion.maxImagenMb),
    expiracionSesionDias: String(configuracion.expiracionSesionDias),
    actualizadoEn: configuracion.actualizadoEn,
  };
}

function esValido(valor: string, maximo: number) {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero >= 1 && numero <= maximo;
}

export default function ConfiguracionGlobalPage() {
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      setFormulario(preparar(await obtenerConfiguracionGlobal(true)));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const valido = formulario && ajustes.every(ajuste => esValido(formulario[ajuste.clave], ajuste.maximo));
  const fecha = formulario?.actualizadoEn ? new Date(formulario.actualizadoEn) : null;

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formulario || !valido || busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const actualizada = await actualizarConfiguracionGlobal({
        maxImagenMb: Number(formulario.maxImagenMb),
        expiracionSesionDias: Number(formulario.expiracionSesionDias),
      });
      setFormulario(preparar(actualizada));
      setSuccess('Configuración guardada. El límite de imágenes se actualiza en los formularios y la duración aplica a las nuevas sesiones.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return <div className="admin-section-content admin-global">
    <AdminSectionHeader
      label="Administración · Configuración global"
      title="Configuración global"
      description="Define los límites y parámetros generales de Petly."
      icon="settings"
    />
    <Feedback error={error} success={success} />
    {loading ? <p className="admin-global__loading" role="status">Cargando configuración…</p>
      : formulario ? <form className="card admin-global__form" onSubmit={event => void guardar(event)}>
        <fieldset className="admin-global__fields" aria-label="Parámetros generales" disabled={busy}>
          {ajustes.map(ajuste => {
            const id = 'config-' + ajuste.clave;
            const invalido = !esValido(formulario[ajuste.clave], ajuste.maximo);
            return <div key={ajuste.clave} className="admin-global__field">
              <div className="admin-global__label">
                <span className="admin-global__icon"><PetlyIcon name={ajuste.icono} /></span>
                <div>
                  <label htmlFor={id}>{ajuste.titulo}</label>
                  <p id={id + '-descripcion'}>{ajuste.descripcion}</p>
                </div>
              </div>
              <div>
                <div className="admin-global__value">
                  <input id={id} type="number" min={1} max={ajuste.maximo} step={1} required
                    value={formulario[ajuste.clave]} aria-invalid={invalido}
                    aria-describedby={id + '-descripcion' + (invalido ? ' ' + id + '-error' : '')}
                    onChange={event => {
                      const valor = event.target.value;
                      setFormulario(actual => actual && { ...actual, [ajuste.clave]: valor });
                      setSuccess('');
                    }} />
                  <span aria-hidden="true">{ajuste.unidad}</span>
                </div>
                {invalido && <p className="admin-global__field-error" id={id + '-error'}>
                  Usa un número entero entre 1 y {ajuste.maximo}.
                </p>}
              </div>
            </div>;
          })}
        </fieldset>
        <p className="admin-global__notice">
          <PetlyIcon name="info" /> Las sesiones ya iniciadas conservan su fecha de expiración actual.
        </p>
        {fecha && Number.isFinite(fecha.getTime()) && <p className="admin-global__updated">
          <PetlyIcon name="clock" /> <span>Última actualización: <time dateTime={formulario.actualizadoEn}>
            {fecha.toLocaleString('es-PE')}
          </time></span>
        </p>}
        <div className="admin-global__actions">
          <button type="submit" disabled={busy || !valido}>
            <PetlyIcon name="save" /> {busy ? 'Guardando…' : 'Guardar configuración'}
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void cargar()}>
            <PetlyIcon name="refresh" /> Recargar
          </button>
        </div>
        <span className="admin-global__paw" aria-hidden="true"><PetlyIcon name="paw" /><PetlyIcon name="paw" /></span>
      </form> : <div>
        <button type="button" className="secondary" onClick={() => void cargar()}>Reintentar</button>
      </div>}
  </div>;
}
