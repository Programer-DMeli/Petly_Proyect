const campos = {
  nombre: 'Nombre del albergue',
  direccion: 'Ubicación / dirección',
  telefono: 'Teléfono de contacto',
  email: 'Correo institucional',
  sitio_web: 'Sitio web',
  foto_url: 'URL de la foto del albergue',
  horario_atencion: 'Horario de atención',
  responsable_nombre: 'Nombre del responsable',
  responsable_email: 'Correo del responsable',
  responsable_telefono: 'Teléfono del responsable',
} as const;

export const institucionVacia = {
  nombre: '', direccion: '', telefono: '', email: '', sitio_web: '', foto_url: '',
  horario_atencion: '', responsable_nombre: '', responsable_email: '', responsable_telefono: '',
  capacidad_maxima: 0, descripcion: '',
};

export type DatosInstitucion = typeof institucionVacia;

export function etiquetaInstitucion(campo: string) {
  if (campo === 'capacidad_maxima') return 'Capacidad máxima';
  if (campo === 'descripcion') return 'Descripción institucional';
  return campos[campo as keyof typeof campos] ?? campo;
}

export default function CamposInstitucion({ datos, onChange }: {
  datos: DatosInstitucion;
  onChange: (datos: DatosInstitucion) => void;
}) {
  return (
    <>
      <div className="grid">
        {(Object.keys(campos) as (keyof typeof campos)[]).map(campo => (
          <label key={campo}>
            {campos[campo]}
            <input type={campo.includes('email') ? 'email' : campo === 'sitio_web' || campo === 'foto_url' ? 'url' : 'text'}
              required={campo === 'nombre' || campo === 'direccion'}
              maxLength={campo === 'foto_url' ? 500 : campo.includes('telefono') ? 20
                : campo === 'direccion' ? 255 : campo === 'horario_atencion' ? 100 : 150}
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
