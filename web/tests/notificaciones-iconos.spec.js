import { test, expect } from '@playwright/test';

for (const role of ['ADOPTANTE', 'ALBERGUE']) {
  test(`iconos de notificación y tipo desconocido para ${role}`, async ({ page }) => {
    const user = { id: '7', correo: 'notificaciones@example.test', rol: role };
    const aviso = { solicitud_id: null, mascota_id: null, mascota_nombre: '', ocurrido_en: '2026-11-30T12:00:00Z', leido_en: null };
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      const send = json => route.fulfill({ json });
      if (path === '/api/auth/refresh') return send({ token: 'prueba', expiresIn: 3600, user });
      if (path === '/api/auth/me') return send(user);
      if (path === '/api/perfil/favoritos') return send([]);
      if (path === '/api/acceso/notificaciones/') return send({ results: [
        { ...aviso, id: 1, tipo: 'SOLICITUD_CREADA', titulo: 'Solicitud creada', mensaje: 'Llegó una solicitud.' },
        { ...aviso, id: 2, tipo: 'TIPO_FUTURO', titulo: 'Aviso futuro', mensaje: 'Contenido original.' },
      ], no_leidas: 2 });
      return send({ results: [], no_leidas: 0, no_leidos: 0 });
    });
    await page.goto(role === 'ALBERGUE' ? '/albergue/mensajes' : '/adoptante/favoritos');
    await page.getByRole('button', { name: /Avisos/ }).click();
    const unknown = page.locator('.workspace-notifications__item').filter({ hasText: 'Aviso futuro' });
    await expect(unknown).toContainText('Contenido original.');
    await expect(unknown.locator('svg.lucide-bell')).toHaveCount(1);
    const known = page.locator('.workspace-notifications__item').filter({ hasText: 'Solicitud creada' });
    await expect(known.locator('svg.lucide-file-plus-2')).toHaveCount(1);
    await expect(unknown).toHaveClass(/is-unread/);
    await expect(unknown.locator('time')).toHaveAttribute('datetime', '2026-11-30T12:00:00Z');
    if (role === 'ALBERGUE') {
      await expect(page.getByRole('heading', { name: 'Notificaciones' })).toBeVisible();
      const filtro = page.locator('.shelter-notifications:visible').getByRole('button', { name: /No leídas/ }).first();
      await filtro.click();
      await expect(unknown).toBeVisible();
      await expect(filtro).toHaveAttribute('aria-pressed', 'true');
      await page.screenshot({ path: '../test-results/notificaciones-albergue.png' });
    }
  });
}
