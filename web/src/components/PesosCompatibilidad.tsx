import { useCallback, useEffect, useState, type FormEvent } from 'react';
import AdminSectionHeader from './AdminSectionHeader';
import Feedback from './Feedback';
import PetlyIcon from './PetlyIcon';
import { errorMessage, json, spring } from '../services/http';
import './pesos-compatibilidad.css';

const criterios = [
  { clave: 'vivienda', nombre: 'Vivienda', icono: 'home', descripcion: 'Considera si el adoptante cuenta con un espacio adecuado.' },
  { clave: 'rutina', nombre: 'Rutina', icono: 'calendar', descripcion: 'Evalúa la compatibilidad con la rutina diaria del adoptante.' },
  { clave: 'convivencia', nombre: 'Convivencia', icono: 'heart', descripcion: 'Analiza si puede convivir con otras mascotas o personas.' },
] as const;

type Criterio = typeof criterios[number]['clave'];
type Pesos = Record<Criterio, number>;
type Reglas = { pesos: Pesos; versionReglas: string };
type Formulario = { pesos: Record<Criterio, string>; versionReglas: string };

const API = '/api/admin/compatibilidad/reglas';

function prepararFormulario(reglas: Reglas): Formulario {
  return {
    versionReglas: reglas.versionReglas,
    pesos: {
      vivienda: String(reglas.pesos.vivienda),
      rutina: String(reglas.pesos.rutina),
      convivencia: String(reglas.pesos.convivencia),
    },
  };
}

function valorNumerico(valor: string) {
  return valor === '' ? Number.NaN : Number(valor);
}

function pesoValido(peso: number) {
  return Number.isInteger(peso) && peso >= 0 && peso <= 100;
}

export default function PesosCompatibilidad() {
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async (signal?: AbortSignal) => {
    setCargando(true);
    setError('');
    try {
      const reglas = await spring<Reglas>(API, { signal });
      if (!signal?.aborted) setFormulario(prepararFormulario(reglas));
    } catch (cause) {
      if (!signal?.aborted) setError(errorMessage(cause));
    } finally {
      if (!signal?.aborted) setCargando(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void cargar(controller.signal);
    return () => controller.abort();
  }, [cargar]);

  const pesos = formulario && {
    vivienda: valorNumerico(formulario.pesos.vivienda),
    rutina: valorNumerico(formulario.pesos.rutina),
    convivencia: valorNumerico(formulario.pesos.convivencia),
  };
  const total = pesos ? pesos.vivienda + pesos.rutina + pesos.convivencia : Number.NaN;
  const pesosValidos = Boolean(pesos && Object.values(pesos).every(pesoValido));
  const valido = pesosValidos && total === 100;

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pesos || !valido || guardando) return;
    setGuardando(true);
    setError('');
    setSuccess('');
    try {
      const reglas = await spring<Reglas>(API, { method: 'PUT', body: json({ pesos }) });
      setFormulario(prepararFormulario(reglas));
      setSuccess('Pesos guardados. Las nuevas consultas usan esta versión.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setGuardando(false);
    }
  }

  return <div className="admin-section-content admin-weights">
    <AdminSectionHeader
      label="Administración · Configuración"
      title="Configurar pesos de compatibilidad"
      description="Define el peso de cada criterio para el cálculo de compatibilidad entre mascotas y adoptantes."
      icon="scale"
    />
    <Feedback error={error} success={success} />
    {cargando ? <p className="admin-weights__message" role="status">Cargando pesos de compatibilidad…</p>
      : !formulario || !pesos ? <div>
        <button type="button" className="secondary" onClick={() => void cargar()}>Recargar configuración</button>
      </div> : <form className="admin-weights__form" onSubmit={event => void guardar(event)}>
        <section className="card admin-weights__panel" aria-labelledby="pesos-compatibilidad-titulo">
          <header className="admin-weights__panel-heading">
            <h2 id="pesos-compatibilidad-titulo"><span className="admin-weights__icon"><PetlyIcon name="sliders" /></span> Pesos de compatibilidad</h2>
            <p className="admin-weights__hint" id="pesos-regla">La suma de los pesos debe ser 100.</p>
          </header>
          <fieldset className="admin-weights__criteria" disabled={guardando} aria-labelledby="pesos-compatibilidad-titulo">
            {criterios.map(({ clave, nombre, descripcion, icono }) => {
              const peso = pesos[clave];
              const dentroDelRango = pesoValido(peso);
              const progreso = Number.isFinite(peso) ? Math.max(0, Math.min(peso, 100)) : 0;

              return <div className="admin-weights__criterion" key={clave}>
                <div className="admin-weights__criterion-copy">
                  <span className="admin-weights__icon"><PetlyIcon name={icono} /></span>
                  <div>
                    <label htmlFor={'peso-' + clave}>{nombre}</label>
                    <p id={'peso-' + clave + '-descripcion'}>{descripcion}</p>
                  </div>
                </div>
                <div className="admin-weights__value">
                  <input id={'peso-' + clave} type="number" min="0" max="100" step="1" required
                    value={formulario.pesos[clave]} aria-invalid={!dentroDelRango}
                    aria-describedby={'peso-' + clave + '-descripcion pesos-regla'}
                    onChange={event => {
                      const valor = event.target.value;
                      setFormulario(actual => actual && { ...actual, pesos: { ...actual.pesos, [clave]: valor } });
                      setSuccess('');
                    }} />
                  <span aria-hidden="true">%</span>
                </div>
                <div className="admin-weights__track" aria-hidden="true">
                  <span style={{ width: progreso + '%' }} />
                </div>
              </div>;
            })}
          </fieldset>
          <div className="admin-weights__total" data-valido={valido} role="status">
            <PetlyIcon name={valido ? 'check' : 'alert'} />
            <strong>Total: {Number.isFinite(total) ? total + '%' : '—'}</strong>
            <span>{valido ? 'Los tres pesos suman 100.' : pesosValidos
              ? 'Los tres pesos deben sumar 100.'
              : 'Cada peso debe ser un número entero entre 0 y 100.'}</span>
          </div>
        </section>
        <div className="admin-weights__footer">
          <button type="submit" disabled={guardando || !valido}>
            <PetlyIcon name="save" /> {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
          <p>Versión activa <strong>{formulario.versionReglas}</strong></p>
        </div>
      </form>}
  </div>;
}
