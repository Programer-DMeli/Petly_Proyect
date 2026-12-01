import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import Feedback from '../../../../components/Feedback';
import PetlyIcon from '../../../../components/PetlyIcon';
import { seccionesFormularioAdopcion } from '../../../../services/formularioAdopcion';
import type { RespuestasAdopcion } from '../../../../services/formularioAdopcion';

const descripciones = [
  'Información para comunicarnos contigo sobre tu solicitud.',
  'Cuéntanos sobre el lugar donde vivirá la mascota.',
  'Conoce el entorno familiar con el que convivirá la mascota.',
  'Queremos conocer tu interés por adoptar y tu experiencia previa con mascotas.',
  'Confirma tu compromiso con el bienestar de la mascota.',
];
const iconos = ['user', 'home', 'users', 'heart', 'shield'] as const;
const placeholders: Record<string, string> = {
  nombreCompleto: 'Ej. Ana Pérez Torres', dni: 'Ej. 74839201',
  direccionHogar: 'Ej. Av. Los Pinos 123, Lima', telefonoContacto: 'Ej. 987 654 321',
  espaciosDisponiblesMascota: 'Ej. Patio, sala, terraza...', motivoAdopcion: 'Cuéntanos tu motivo para adoptar...',
  planCuidado: 'Ej. Paseos, alimentación, limpieza y visitas veterinarias.',
};
const ejemplos: readonly RespuestasAdopcion[] = [
  { nombreCompleto: 'Ana Pérez Torres', dni: '12345678', direccionHogar: 'Av. Los Pinos 123, Lima', telefonoContacto: '987 654 321' },
  { tipoPropiedadVivienda: 'Propia', espaciosDisponiblesMascota: 'Sala y patio seguro' },
  { tieneAlergias: false, vivesConPersonasEspeciales: false },
  { motivoAdopcion: 'Quiero ofrecer un hogar estable y cariñoso a una mascota.', planCuidado: 'Organizaré su alimentación, paseos, limpieza y visitas veterinarias.', haCuidadoMascotasAntes: false },
];

export default function FormularioAdopcion({ catalogo, albergue, iniciales, enviando, error, onEnviar, onDirty }: {
  catalogo: string; albergue: string; iniciales: RespuestasAdopcion; enviando: boolean; error: string;
  onEnviar: (respuestas: RespuestasAdopcion) => void; onDirty: () => void;
}) {
  const [respuestas, setRespuestas] = useState<RespuestasAdopcion>(iniciales);
  const [paso, setPaso] = useState(0);
  const [alcanzado, setAlcanzado] = useState(0);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const [navegado, setNavegado] = useState(false);
  const [confirmarEjemplo, setConfirmarEjemplo] = useState(false);
  const seccion = seccionesFormularioAdopcion[paso];

  useEffect(() => { if (navegado) heading.current?.focus({ preventScroll: true }); }, [paso, navegado]);

  function actualizar(nombre: string, valor: string | boolean) {
    setRespuestas(actuales => ({ ...actuales, [nombre]: valor }));
    setErrores(actuales => ({ ...actuales, [nombre]: '' }));
    onDirty();
  }
  function validar(indice: number) {
    const nuevos: Record<string, string> = {};
    for (const campo of seccionesFormularioAdopcion[indice].campos) {
      if (campo.cuando && !campo.cuando(respuestas)) continue;
      const valor = respuestas[campo.nombre];
      if (valor === undefined || (typeof valor === 'string' && !valor.trim())) nuevos[campo.nombre] = 'Completa este campo.';
      else if (campo.tipo === 'dni' && !/^[0-9]{8}$/.test(String(valor).trim())) nuevos[campo.nombre] = 'Ingresa los 8 dígitos del DNI.';
    }
    setErrores(nuevos);
    if (Object.keys(nuevos).length) {
      const primerCampo = Object.keys(nuevos)[0];
      window.requestAnimationFrame(() => document.getElementById(`adopcion-${primerCampo}`)?.focus());
      return false;
    }
    return true;
  }
  function aplicarEjemplo() {
    const ejemplo = ejemplos[paso];
    if (!ejemplo) return;
    setRespuestas(actuales => {
      const nuevas = { ...actuales };
      for (const campo of seccion.campos) delete nuevas[campo.nombre];
      return { ...nuevas, ...ejemplo };
    });
    setErrores({});
    setConfirmarEjemplo(false);
    onDirty();
  }
  function solicitarEjemplo() {
    const hayRespuestas = seccion.campos.some(campo => {
      const valor = respuestas[campo.nombre];
      return typeof valor === 'boolean' || (typeof valor === 'string' && valor.trim() !== '');
    });
    if (hayRespuestas) setConfirmarEjemplo(true);
    else aplicarEjemplo();
  }
  function ir(indice: number) { setNavegado(true); setErrores({}); setConfirmarEjemplo(false); setPaso(indice); }
  function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviando || !validar(paso)) return;
    if (paso < seccionesFormularioAdopcion.length - 1) {
      setAlcanzado(actual => Math.max(actual, paso + 1));
      ir(paso + 1);
      return;
    }
    for (let indice = 0; indice < paso; indice += 1) {
      if (!validar(indice)) {
        setNavegado(true);
        setPaso(indice);
        return;
      }
    }
    const datos: RespuestasAdopcion = {};
    for (const { campos } of seccionesFormularioAdopcion) for (const campo of campos) {
      if (campo.cuando && !campo.cuando(respuestas)) continue;
      const valor = respuestas[campo.nombre];
      if (valor !== undefined) datos[campo.nombre] = typeof valor === 'string' ? valor.trim() : valor;
    }
    onEnviar(datos);
  }

  return <form className="adoption-form" onSubmit={enviar} noValidate>
    <ol className="adoption-form__steps" aria-label="Progreso de la solicitud">
      {seccionesFormularioAdopcion.map(({ titulo }, indice) => <li key={titulo} className={indice < paso ? 'is-complete' : indice === paso ? 'is-active' : ''}>
        <button type="button" disabled={indice > alcanzado || enviando} aria-current={indice === paso ? 'step' : undefined}
          onClick={() => ir(indice)}>
          <span className="adoption-form__step-circle" aria-hidden="true">{indice < paso ? '✓' : indice + 1}</span>
          <span>{titulo}<span className="adoption-form__sr-only">{indice < paso ? ', completado' : indice === paso ? ', paso actual' : ', pendiente'}</span></span>
        </button>
      </li>)}
    </ol>
    <fieldset className={`adoption-section${paso === 2 ? ' adoption-section--convivencia' : paso === 3 ? ' adoption-section--motivacion' : paso === 4 ? ' adoption-section--compromisos' : ''}`} disabled={enviando} key={paso}>
      <legend className="adoption-form__sr-only">{seccion.titulo}</legend>
      <div className="adoption-form__section-heading">
        <span className="adoption-form__section-icon"><PetlyIcon name={iconos[paso]} /></span>
        <div><h2 ref={heading} tabIndex={-1}>{seccion.titulo}</h2><p>{descripciones[paso]}</p></div>
        {paso === 2 && <span className="adoption-form__heading-paw"><PetlyIcon name="paw" /></span>}
        {import.meta.env.DEV && paso < ejemplos.length && <button type="button" className="adoption-form__example" onClick={solicitarEjemplo}><PetlyIcon name="sparkle" /> Usar ejemplo</button>}
        <span className="adoption-form__step-badge">Paso {paso + 1} de 5</span>
      </div>
      {confirmarEjemplo && <div className="adoption-form__example-confirm" role="group" aria-label="Confirmar datos de ejemplo">
        <p>Este ejemplo reemplazará las respuestas de este paso. ¿Quieres continuar?</p>
        <div><button type="button" className="secondary" onClick={() => setConfirmarEjemplo(false)}>Cancelar</button><button type="button" onClick={aplicarEjemplo}>Reemplazar respuestas</button></div>
      </div>}
      <div className="adoption-fields">
        {seccion.campos.filter(campo => !campo.cuando || campo.cuando(respuestas)).map(campo => {
          const valor = respuestas[campo.nombre];
          const id = `adopcion-${campo.nombre}`;
          const errorId = `${id}-error`;
          const invalido = Boolean(errores[campo.nombre]);
          const titulo = campo.pregunta ?? campo.etiqueta;
          return <div key={campo.nombre} className={`adoption-form__field adoption-form__field--${campo.nombre}${campo.tipo === 'area' ? ' adoption-field--wide' : ''}`}>
            {campo.nombre === 'haCuidadoMascotasAntes' || (paso === 4 && campo.tipo === 'booleano') ? <>
              <label htmlFor={id}>{titulo} <span className="adoption-form__required">*</span></label>
              <select id={id} name={campo.nombre} value={valor === undefined ? '' : String(valor)} aria-invalid={invalido}
                aria-describedby={invalido ? errorId : undefined} onChange={event => actualizar(campo.nombre, event.target.value === '' ? '' : event.target.value === 'true')}>
                <option value="">Selecciona una opción</option><option value="true">Sí</option><option value="false">No</option>
              </select>
            </> : campo.tipo === 'booleano' ? <fieldset className="adoption-form__radio-group" aria-describedby={invalido ? errorId : undefined}>
              {paso === 2 && <span className="adoption-form__question-icon"><PetlyIcon name={campo.nombre === 'tieneAlergias' ? 'pulse' : 'users'} /></span>}
              <legend>{titulo} <span className="adoption-form__required">*</span>
                {paso === 2 && <span className="adoption-form__question-help">{campo.nombre === 'tieneAlergias'
                  ? 'Es importante saber si existe alguna alergia para una convivencia segura.'
                  : 'Cuéntanos sobre las personas que convivirán con la mascota en el hogar.'}</span>}
              </legend>
              <div className="adoption-form__radio-options">{[true, false].map((opcion, indice) => <label key={String(opcion)}>
                <input id={indice === 0 ? id : undefined} type="radio" name={campo.nombre} value={String(opcion)}
                  checked={valor === opcion} aria-invalid={invalido} onChange={() => actualizar(campo.nombre, opcion)} />
                {opcion ? 'Sí' : 'No'}
              </label>)}</div>
            </fieldset> : <>
              <label htmlFor={id}>{titulo} <span className="adoption-form__required">*</span></label>
              {campo.tipo === 'opciones' ? <select id={id} name={campo.nombre} value={String(valor ?? '')} aria-invalid={invalido}
                aria-describedby={invalido ? errorId : undefined} onChange={event => actualizar(campo.nombre, event.target.value)}>
                <option value="">Selecciona una opción</option>{campo.opciones?.map(opcion => <option key={opcion}>{opcion}</option>)}
              </select> : campo.tipo === 'area' ? <textarea id={id} name={campo.nombre} value={String(valor ?? '')} maxLength={2000}
                placeholder={placeholders[campo.nombre]} aria-invalid={invalido} aria-describedby={invalido ? errorId : undefined}
                onChange={event => actualizar(campo.nombre, event.target.value)} /> : <input id={id} name={campo.nombre}
                type={campo.tipo === 'telefono' ? 'tel' : 'text'} value={String(valor ?? '')} placeholder={placeholders[campo.nombre]}
                inputMode={campo.tipo === 'dni' ? 'numeric' : undefined} pattern={campo.tipo === 'dni' ? '[0-9]{8}' : undefined}
                maxLength={campo.tipo === 'dni' ? 8 : campo.tipo === 'telefono' ? 32 : 250}
                autoComplete={campo.nombre === 'nombreCompleto' ? 'name' : campo.nombre === 'direccionHogar' ? 'street-address' : campo.tipo === 'telefono' ? 'tel' : 'off'}
                aria-invalid={invalido} aria-describedby={invalido ? errorId : undefined} onChange={event => actualizar(campo.nombre, event.target.value)} />}
            </>}
            {paso === 3 && campo.tipo === 'area' && <span className="adoption-form__counter">{String(valor ?? '').length}/2000</span>}
            {invalido && <p id={errorId} className="adoption-form__error" role="alert">{errores[campo.nombre]}</p>}
          </div>;
        })}
      </div>
      {paso === 4 && <div className="adoption-form__privacy"><PetlyIcon name="lock" /><div><strong>Privacidad de tus datos</strong><p>Tus respuestas se compartirán con {albergue || 'el refugio'} mientras tu autorización esté vigente.</p></div></div>}
    </fieldset>
    <Feedback error={error} />
    <div className="adoption-form__actions">
      {paso === 0 ? <Link className="button secondary" to={catalogo}>Cancelar</Link> :
        <button className="secondary" type="button" disabled={enviando} onClick={() => ir(paso - 1)}>← Anterior</button>}
      {paso === 4 && <p className="adoption-form__send-note"><PetlyIcon name="info" /> La solicitud solo se envía al albergue al pulsar «Enviar solicitud».</p>}
      <button type="submit" disabled={enviando}>{enviando ? 'Enviando…' : paso === 4 ? <>Enviar solicitud <PetlyIcon name="send" /></> : 'Continuar →'}</button>
    </div>
  </form>;
}
