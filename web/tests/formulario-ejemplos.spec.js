import { expect, test } from '@playwright/test';

test('los ejemplos afectan solo al paso elegido y respetan la confirmación', async ({ page }) => {
  const user = { id: '1', correo: 'prueba@example.test', rol: 'ADOPTANTE' };
  let envios = 0;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const send = json => route.fulfill({ json });
    if (path === '/api/auth/refresh') return send({ token: 'prueba', expiresIn: 3600, user });
    if (path === '/api/auth/me') return send(user);
    if (path === '/api/catalogo/12') return send({ id: 12, nombre: 'Luna', albergue: 'Refugio', albergueId: 7, especie: 'Perro', estado: 'Disponible' });
    if (path === '/api/perfil') return send({ finalizado: true });
    if (path === '/api/autorizaciones') return send([{ albergueId: 7, estado: 'ACTIVA' }]);
    if (path === '/api/acceso/verificaciones-kyc/') return send([{ nombres: 'Datos', apellidos: 'Reales', dni: '87654321' }]);
    if (path === '/api/solicitudes' && route.request().method() === 'POST') { envios++; return send({}); }
    if (path === '/api/perfil/favoritos') return send([]);
    return send([]);
  });
  await page.goto('/adoptante/catalogo/12/solicitud');
  const formulario = page.locator('.adoption-form');
  const ejemplo = formulario.getByRole('button', { name: 'Usar ejemplo' });
  await expect(formulario.getByLabel('Nombre completo')).toHaveValue('Datos Reales');
  await ejemplo.click();
  const confirmacion = formulario.getByRole('group', { name: 'Confirmar datos de ejemplo' });
  await expect(confirmacion).toBeVisible();
  await confirmacion.getByRole('button', { name: 'Cancelar' }).click();
  await expect(formulario.getByLabel('Nombre completo')).toHaveValue('Datos Reales');
  await ejemplo.click();
  await confirmacion.getByRole('button', { name: 'Reemplazar respuestas' }).click();
  await expect(formulario.getByLabel('Nombre completo')).toHaveValue('Ana Pérez Torres');
  await formulario.getByRole('button', { name: /Continuar/ }).click();
  await ejemplo.click();
  await expect(formulario.getByLabel('Propiedad de vivienda')).toHaveValue('Propia');
  await formulario.getByRole('button', { name: /Continuar/ }).click();
  await ejemplo.click();
  await formulario.getByRole('button', { name: /Continuar/ }).click();
  await ejemplo.click();
  await formulario.getByRole('button', { name: /Continuar/ }).click();
  await expect(ejemplo).toHaveCount(0);
  await expect(formulario.getByLabel('¿Aceptas la esterilización según indicación veterinaria?')).toHaveValue('');
  expect(envios).toBe(0);
  await formulario.getByRole('button', { name: /Anterior/ }).click();
  await expect(formulario.getByLabel('¿Por qué quieres adoptar?')).toHaveValue('Quiero ofrecer un hogar estable y cariñoso a una mascota.');
});
