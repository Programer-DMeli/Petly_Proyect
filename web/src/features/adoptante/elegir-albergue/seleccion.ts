const clave = (cuenta: string) => `petly.albergue-elegido.${cuenta}`;

export function guardarAlbergueElegido(cuenta: string, albergueId: number) {
  sessionStorage.setItem(clave(cuenta), String(albergueId));
}

export function albergueElegido(cuenta: string): number | null {
  const id = Number(sessionStorage.getItem(clave(cuenta)));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
