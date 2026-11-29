export function isShelterHome(pathname: string, search: string) {
  return /^\/albergue\/?$/i.test(pathname) && !new URLSearchParams(search).has('seccion');
}

export const shelterDataPath = '/albergue?seccion=datos';
export const shelterProfilePath = '/albergue/perfil';
export const mascotasRegistradasPath = '/albergue/mascotas';
export const registrarMascotaPath = '/albergue/registrar-mascota';
const shelterSections = ['datos', 'mascotas', 'perfiles'] as const;

export function getShelterSection(search: string | URLSearchParams) {
  const section = new URLSearchParams(search).get('seccion');
  return shelterSections.find(value => value === section) ?? shelterSections[0];
}
