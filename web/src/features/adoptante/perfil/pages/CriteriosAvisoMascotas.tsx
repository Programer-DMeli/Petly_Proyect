import { useEffect, useState, type FormEvent } from 'react';
import Feedback from '../../../../components/Feedback';
import { errorMessage } from '../../../../services/http';
import {
  getCriteriosAviso,
  guardarCriteriosAviso,
  type CriteriosAviso,
} from '../../../../services/notificacionesApi';

import { useGuideDirty } from '../guia/guiaAdopcion';

const filtros = [
  { campo: 'especie', etiqueta: 'Especie', opciones: [
    ['PERRO', 'Perro'], ['GATO', 'Gato'], ['OTRO', 'Otro'],
  ] },
  { campo: 'tamanio', etiqueta: 'Tamaño', opciones: [
    ['PEQUENO', 'Pequeño'], ['MEDIANO', 'Mediano'], ['GRANDE', 'Grande'],
  ] },
  { campo: 'temperamento', etiqueta: 'Temperamento', opciones: [
    ['TRANQUILO', 'Tranquilo'], ['ACTIVO', 'Activo'], ['JUGUETON', 'Juguetón'],
    ['TIMIDO', 'Tímido'], ['SOCIABLE', 'Sociable'], ['INDEPENDIENTE', 'Independiente'],
    ['POR_EVALUAR', 'Por evaluar'],
  ] },
] as const;

const edades = [
  { campo: 'edad_min_meses', etiqueta: 'Desde' },
  { campo: 'edad_max_meses', etiqueta: 'Hasta' },
] as const;

export default function CriteriosAvisoMascotas() {
  const [criterios, setCriterios] = useState<CriteriosAviso | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dirty, setDirty] = useState(false);
  useGuideDirty(dirty);
  const [busy, setBusy] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    getCriteriosAviso().then(datos => {
      if (vigente) setCriterios(datos);
    }).catch(causa => {
      if (vigente) setError(errorMessage(causa));
    });
    return () => { vigente = false; };
  }, [intento]);

  function editar(cambios: Partial<CriteriosAviso>) {
    setDirty(true);
    setCriterios(actual => actual && { ...actual, ...cambios });
    setError('');
    setSuccess('');
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!criterios || busy) return;
    setSuccess('');
    const { edad_min_meses, edad_max_meses } = criterios;
    if (edad_min_meses !== null && edad_max_meses !== null && edad_min_meses > edad_max_meses) {
      setError('La edad mínima no puede superar la máxima.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const guardados = await guardarCriteriosAviso(criterios);
      setCriterios(guardados);
      setDirty(false);
      setSuccess(guardados.activo ? 'Avisos activados en web y Android.' : 'Criterios guardados con los avisos desactivados.');
    } catch (causa) {
      setError(errorMessage(causa));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="notification-settings__panel" aria-labelledby="aviso-mascotas">
      <h2 id="aviso-mascotas">Avisos de nuevas mascotas</h2>
      <p>Recibe en tu bandeja avisos de nuevas mascotas que cumplan todos los filtros que elijas.</p>
      <Feedback error={error} success={success} />
      {criterios ? (
        <form onSubmit={evento => void guardar(evento)}>
          <fieldset disabled={busy}>
            <label className="notification-settings__choice notification-settings__choice--featured">
              <span>Activar avisos de nuevas mascotas</span>
              <input type="checkbox" checked={criterios.activo} onChange={e => editar({ activo: e.target.checked })} />
            </label>
            <div className="notification-settings__filters">
              {filtros.map(({ campo, etiqueta, opciones }) => (
                <label key={campo}>
                  {etiqueta}
                  <select value={criterios[campo]} onChange={e => editar({ [campo]: e.target.value })}>
                    <option value="">Cualquiera</option>
                    {opciones.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <fieldset className="notification-settings__age">
              <legend>Edad en meses</legend>
              <div className="notification-settings__range">
                {edades.map(({ campo, etiqueta }) => (
                  <label key={campo}>
                    {etiqueta}
                    <input type="number" min={0} max={600} step={1} value={criterios[campo] ?? ''}
                      onChange={e => editar({ [campo]: e.target.value === '' ? null : e.target.valueAsNumber })} />
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit">Guardar avisos</button>
          </fieldset>
        </form>
      ) : error ? (
        <button type="button" onClick={() => { setError(''); setIntento(intento + 1); }}>Reintentar</button>
      ) : (
        <p role="status">Cargando criterios…</p>
      )}
    </section>
  );
}
