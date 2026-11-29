import { expect, test } from '@playwright/test';

const base = '/api/acceso/verificaciones-kyc/';
const prueba = {
  id: 1, nombres: 'Valeria', apellidos: 'Persona de prueba', dni: '00000001',
  estado: 'PENDIENTE_REVISION', coincide: null, proveedor: '', referencia_reniec: '',
  fecha_consulta: null, error_servicio: '', motivo_revision: '', tiene_anverso: true, tiene_reverso: true,
};
const sinDocumentos = {
  ...prueba, id: 2, nombres: 'Diego', dni: '00000002', estado: 'PENDIENTE',
  tiene_anverso: false, tiene_reverso: false,
};

for (const width of [1440, 390]) {
  test('Revisión de identidad presenta casos y conserva sus acciones a ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const usuario = { id: '8', correo: 'admin@example.test', rol: 'ADMIN' };
    let caso = prueba;
    let recargas = 0;
    const descargas = [];
    const decisiones = [];

    await page.route('**/api/**', route => {
      const { pathname } = new URL(route.request().url());
      const responder = (json, status = 200) => route.fulfill({ json, status });
      if (pathname === '/api/auth/refresh') return responder({}, 401);
      if (pathname === '/api/auth/login') return responder({ token: 'admin-prueba', expiresIn: 3600, user: usuario });
      if (pathname === '/api/auth/me') return responder(usuario);
      if (pathname.startsWith(base)) {
        expect(route.request().headers().authorization).toBe('Bearer admin-prueba');
        if (pathname === base) {
          recargas += 1;
          return responder({ results: [caso, sinDocumentos] });
        }
        if (pathname.startsWith(base + '1/documentos/')) {
          descargas.push(pathname);
          return route.fulfill({ contentType: 'application/octet-stream', body: 'Documento sintético' });
        }
        if (pathname === base + '1/revision/') {
          const decision = route.request().postDataJSON();
          decisiones.push(decision);
          caso = { ...caso, estado: decision.decision, motivo_revision: decision.motivo };
          return responder(caso);
        }
      }
      return responder({ total_adopciones: 0, total_albergues: 0, albergues: [], adopciones_recientes: [], total: 0, recientes: [] });
    });

    await page.goto('/acceso');
    await page.getByLabel('Correo electrónico', { exact: true }).fill(usuario.correo);
    await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL('/administracion');
    if (width === 390) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
    await page.getByRole('navigation', { name: 'Navegación de administración' })
      .getByRole('link', { name: 'Revisión de identidad', exact: true }).click();
    await expect(page).toHaveURL('/administracion/verificaciones-kyc');

    const fila = page.getByRole('article', { name: 'Valeria Persona de prueba' });
    await expect(fila).toBeVisible();
    await expect(fila).toContainText('Pendiente de revisión');
    await expect(fila).toContainText('Sin resultado');
    expect(await fila.locator('img').evaluate(imagen => imagen.decode().then(() => imagen.naturalWidth))).toBeGreaterThan(0);
    await expect(page.getByRole('article', { name: 'Diego Persona de prueba' })).toContainText('Sin documentos adjuntos');
    expect(await fila.evaluate(elemento => getComputedStyle(elemento).gridTemplateColumns.split(' ').length))
      .toBe(width === 390 ? 1 : 3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const actualizar = page.getByRole('button', { name: 'Actualizar lista' });
    await expect(actualizar).toBeEnabled();
    const recargasIniciales = recargas;
    await actualizar.press('Enter');
    await expect.poll(() => recargas).toBe(recargasIniciales + 1);
    await expect(actualizar).toBeEnabled();
    for (const lado of ['anverso', 'reverso']) {
      const evento = page.waitForEvent('download');
      await fila.getByRole('button', { name: 'Descargar ' + lado }).press('Enter');
      expect((await evento).suggestedFilename()).toContain(lado);
    }
    expect(descargas).toEqual([base + '1/documentos/anverso/', base + '1/documentos/reverso/']);
    await fila.getByRole('button', { name: 'Rechazar', exact: true }).press('Enter');
    await expect(page.getByRole('alert')).toContainText('Escribe el motivo');
    expect(decisiones).toHaveLength(0);
    await fila.getByLabel('Motivo de la decisión').fill('Motivo sintético de prueba.');
    await fila.getByRole('button', { name: 'Rechazar', exact: true }).press('Enter');
    await expect(fila).toContainText('Rechazado manualmente');
    expect(decisiones).toEqual([{ decision: 'RECHAZADO_MANUAL', motivo: 'Motivo sintético de prueba.' }]);
    await expect(fila.getByRole('button', { name: 'Rechazar', exact: true })).toHaveCount(0);
  });
}
