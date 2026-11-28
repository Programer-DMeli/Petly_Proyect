export function isShelterHome(pathname: string, search: string) {
  return /^\/albergue\/?$/i.test(pathname) && !new URLSearchParams(search).has('seccion');
}

export const shelterSections = ['datos', 'infraestructura', 'mascotas', 'perfiles'];

export function getShelterSection(search: string | URLSearchParams) {
  const section = new URLSearchParams(search).get('seccion');
  return shelterSections.find(value => value === section) ?? shelterSections[0];
}
