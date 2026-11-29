import { expect, test } from '@playwright/test';

const API = '/api/admin/configuracion-global';

for (const width of [1440, 390]) {
  test('Configuración global valida, guarda y recarga a ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const usuario = { id: '1', correo: 'admin@example.test', rol: 'ADMIN' };
    let ajustes = { maxImagenMb: 5, expiracionSesionDias: 30, actualizadoEn: '2026-11-24T12:55:20' };
    let disponible = false;
    const guardados = [];
    await page.route('**/api/**', route => {
      const { pathname } = new URL(route.request().url());
      const responder = (json, status = 200) => route.fulfill({ json, status });
      if (pathname === '/api/auth/refresh') return responder({}, 401);
      if (pathname === '/api/auth/login') return responder({ token: 'admin-prueba', expiresIn: 3600, user: usuario });
      if (pathname === '/api/auth/me') return responder(usuario);
      if (pathname === API) {
        expect(route.request().headers().authorization).toBe('Bearer admin-prueba');
        if (!disponible) return responder({ detail: 'Configuración temporalmente indisponible.' }, 503);
        if (route.request().method() === 'PUT') {
          guardados.push(route.request().postDataJSON());
          ajustes = { ...guardados.at(-1), actualizadoEn: '2026-11-29T14:00:00' };
        }
        return responder(ajustes);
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
      .getByRole('link', { name: 'Configuración global', exact: true }).click();
    await expect(page).toHaveURL('/administracion/configuracion-global');
    await expect(page.getByRole('heading', { name: 'Configuración global', exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Configuración temporalmente indisponible.');
    disponible = true;
    await page.getByRole('button', { name: 'Reintentar' }).press('Enter');

    const imagen = page.getByLabel('Tamaño máximo por imagen (MB)', { exact: true });
    const duracion = page.getByLabel('Duración de nuevas sesiones (días)', { exact: true });
    const guardar = page.getByRole('button', { name: 'Guardar configuración' });
    await expect(imagen).toHaveValue('5');
    await expect(duracion).toHaveValue('30');
    await expect(page.getByText('Las sesiones ya iniciadas conservan su fecha de expiración actual.')).toBeVisible();
    await expect(page.locator('.admin-global__updated time')).toHaveAttribute('datetime', ajustes.actualizadoEn);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await imagen.fill('21');
    await expect(imagen).toHaveAttribute('aria-invalid', 'true');
    await expect(guardar).toBeDisabled();
    await imagen.fill('8');
    await duracion.fill('30.5');
    await expect(duracion).toHaveAttribute('aria-invalid', 'true');
    await expect(guardar).toBeDisabled();
    await duracion.clear();
    await expect(guardar).toBeDisabled();
    expect(guardados).toHaveLength(0);

    await duracion.fill('45');
    await guardar.press('Enter');
    await expect(page.getByRole('status')).toContainText('Configuración guardada.');
    await expect(page.locator('.admin-global__updated time')).toHaveAttribute('datetime', '2026-11-29T14:00:00');
    expect(guardados).toEqual([{ maxImagenMb: 8, expiracionSesionDias: 45 }]);

    await imagen.fill('9');
    await page.getByRole('button', { name: 'Recargar', exact: true }).press('Enter');
    await expect(imagen).toHaveValue('8');
    await expect(duracion).toHaveValue('45');
    expect(guardados).toHaveLength(1);
  });
}
