export const rutaElegirAlbergue = '/adoptante/elegir-albergue';

export function rutaCatalogoAlbergue(id: number) {
  return `/adoptante/albergue/${id}`;
}

export function rutaPerfilPublicoAlbergue(id: number) {
  return `/albergues/${id}`;
}
