import {
  camposInstitucion, limiteCampoInstitucion, tipoCampoInstitucion, type DatosInstitucion,
} from './datosInstitucion';

type DatosSinFoto = Omit<DatosInstitucion, 'foto_url'>;

export default function CamposInstitucion({ datos, onChange }: {
  datos: DatosSinFoto;
  onChange: (datos: DatosSinFoto) => void;
}) {
  return (
    <>
      <div className="grid">
        {(Object.keys(camposInstitucion) as (keyof typeof camposInstitucion)[])
          .filter(campo => campo !== 'foto_url').map(campo => (
          <label key={campo}>
            {camposInstitucion[campo]}
            <input type={tipoCampoInstitucion(campo)}
              required={campo === 'nombre' || campo === 'direccion'}
              maxLength={limiteCampoInstitucion(campo)}
              value={datos[campo]}
              onChange={e => onChange({ ...datos, [campo]: e.target.value })}
            />
          </label>
        ))}
        <label>
          Capacidad máxima
          <input type="number" min={0} step={1} required value={datos.capacidad_maxima}
            onChange={e => onChange({ ...datos, capacidad_maxima: Number(e.target.value) })} />
        </label>
      </div>
      <label>
        Descripción institucional
        <textarea value={datos.descripcion} onChange={e => onChange({ ...datos, descripcion: e.target.value })} />
      </label>
    </>
  );
}
