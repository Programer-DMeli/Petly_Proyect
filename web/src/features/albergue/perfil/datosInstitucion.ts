export const camposInstitucion = {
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

export function tipoCampoInstitucion(campo: keyof typeof camposInstitucion) {
  if (campo.includes('email')) return 'email';
  if (campo === 'sitio_web' || campo === 'foto_url') return 'url';
  return 'text';
}

export function limiteCampoInstitucion(campo: keyof typeof camposInstitucion) {
  if (campo === 'foto_url') return 500;
  if (campo.includes('telefono')) return 20;
  if (campo === 'direccion') return 255;
  if (campo === 'horario_atencion') return 100;
  return 150;
}

export const institucionVacia = {
  nombre: '', direccion: '', telefono: '', email: '', sitio_web: '', foto_url: '',
  horario_atencion: '', responsable_nombre: '', responsable_email: '', responsable_telefono: '',
  capacidad_maxima: 0, descripcion: '',
};

export type DatosInstitucion = typeof institucionVacia;

export function etiquetaInstitucion(campo: string) {
  if (campo === 'capacidad_maxima') return 'Capacidad máxima';
  if (campo === 'descripcion') return 'Descripción institucional';
  return camposInstitucion[campo as keyof typeof camposInstitucion] ?? campo;
}
