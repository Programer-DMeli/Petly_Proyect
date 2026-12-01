import { test, expect } from '@playwright/test';

test('el ejemplo protege los datos existentes y conserva la ficha veterinaria', async ({ page }) => {
  let posts = 0;
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/refresh') return route.fulfill({ status: 401 });
    if (path === '/api/auth/login') return route.fulfill({ json: { token: 'prueba', expiresIn: 3600, user: { id: '8', correo: 'albergue@example.test', rol: 'ALBERGUE' } } });
    if (path === '/api/auth/me') return route.fulfill({ json: { id: '8', correo: 'albergue@example.test', rol: 'ALBERGUE' } });
    if (path === '/api/configuracion/limite-imagen') return route.fulfill({ json: { maxImagenMb: 5 } });
    if (path === '/api/albergues/mi-perfil/') return route.fulfill({ json: { id: 1, nombre: 'Refugio', direccion: 'Lima', telefono: '999000111', email: 'albergue@example.test' } });
    if (path === '/api/mascotas/' && route.request().method() === 'POST') posts++;
    return route.fulfill({ json: { results: [], count: 0, next: null } });
  });
  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill('albergue@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('prueba-local');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('region', { name: 'Accesos rápidos' }).getByRole('link', { name: 'Registrar mascota' }).click();
  const name = page.getByLabel('Nombre de la mascota');
  await name.fill('Nombre propio');
  await page.getByLabel('Estado de salud general').fill('Información clínica existente');
  await page.getByRole('button', { name: 'Usar ejemplo' }).click();
  const confirmation = page.getByRole('group', { name: 'Confirmar datos de ejemplo' });
  await confirmation.getByRole('button', { name: 'Cancelar' }).click();
  await expect(name).toHaveValue('Nombre propio');
  await page.getByRole('button', { name: 'Usar ejemplo' }).click();
  await confirmation.getByRole('button', { name: 'Reemplazar datos' }).click();
  await expect(name).toHaveValue('Luna');
  await expect(page.getByLabel('Estado de salud general')).toHaveValue('Información clínica existente');
  expect(posts).toBe(0);
});
