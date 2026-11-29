import { expect, test } from '@playwright/test';

test('el albergue revisa y destaca testimonios con teclado en un panel adaptable', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const usuario = { id: '8', correo: 'albergue@example.test', rol: 'ALBERGUE' };
  const api = '/api/contratos/casos-exito/';
  const luna = {
    id: 21, solicitud_id: 41, mascota_nombre: 'Luna', albergue_nombre: 'Huellitas',
    historia: 'Luna se adaptó a su nuevo hogar.', creado_en: '2026-11-22T12:00:00Z',
    fotos: [{ id: 1, descarga_url: `${api}21/fotos/1/`, mime_type: 'image/png' }],
  };
  const nube = { ...luna, id: 22, solicitud_id: 42, mascota_nombre: 'Nube', fotos: [] };
  const decisiones = [];
  let fotoPrivadaConsultada = false;
  let autenticado = false;
  let falloCarga = false;
  let falloRechazo = true;
  let destacado = false;
  let cambiosDestacado = 0;
  const publicada = { ...luna, publicado_en: '2026-11-23T12:00:00Z' };

  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/auth/refresh' && !autenticado) return route.fulfill({ status: 401 });
    if (path === '/api/auth/refresh' || path === '/api/auth/login') {
      autenticado = true;
      return route.fulfill({ json: { token: 'prueba', expiresIn: 3600, user: usuario } });
    }
    if (path === '/api/auth/me') return route.fulfill({ json: usuario });
    if (path === '/api/albergues/mi-perfil/') return route.fulfill({ json: { id: 8, nombre: 'Huellitas' } });
    if (path === `${api}pendientes/`) {
      const results = [luna, nube].filter(story =>
        decisiones.every(([url]) => url !== `${api}${story.id}/revisar/`)
      );
      return route.fulfill({ json: { results, count: results.length, next: null } });
    }
    if (path === `${api}publicados/`) {
      if (falloCarga) {
        falloCarga = false;
        return route.fulfill({ status: 503, json: { detail: 'No se pudieron cargar las historias publicadas.' } });
      }
      const results = decisiones.some(([, datos]) => datos.decision === 'APROBAR') ? [{ ...publicada, destacado }] : [];
      return route.fulfill({ json: { results, next: null } });
    }
    if (path === luna.fotos[0].descarga_url) {
      if (!decisiones.some(([, datos]) => datos.decision === 'APROBAR')) {
        expect(request.headers().authorization).toBe('Bearer prueba');
        fotoPrivadaConsultada = true;
      }
      return route.fulfill({
        contentType: 'image/png',
        path: 'public/images/carruseles/imagen_4.png',
      });
    }
    if (path.endsWith('/revisar/')) {
      const datos = request.postDataJSON();
      if (datos.decision === 'RECHAZAR' && falloRechazo) {
        falloRechazo = false;
        return route.fulfill({ status: 503, json: { detail: 'No se guardó la revisión. Intenta de nuevo.' } });
      }
      decisiones.push([path, datos]);
      return route.fulfill({ json: datos.decision === 'APROBAR'
        ? { ...publicada, destacado: false }
        : { ...nube, estado: 'RECHAZADO', motivo_revision: datos.motivo, publicado_en: null } });
    }
    if (path === `${api}21/destacar/`) {
      expect(request.postDataJSON()).toEqual({ destacado: !destacado });
      destacado = !destacado;
      cambiosDestacado++;
      return route.fulfill({ json: { id: 21, destacado } });
    }
    return route.fulfill({ json: { results: [], next: null } });
  });

  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill(usuario.correo);
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/albergue$/);
  const menu = page.getByRole('button', { name: 'Abrir menú de navegación' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: /Testimonios destacados/ }).click();

  await expect(page.getByRole('heading', { name: 'Testimonios destacados' })).toBeVisible();
  const pendientes = page.getByRole('region', { name: 'Historias pendientes de revisión' });
  const publicadas = page.getByRole('region', { name: 'Historias publicadas' });
  await expect(publicadas.getByText('Las historias aprobadas aparecerán aquí.')).toBeVisible();
  falloCarga = true;
  await publicadas.getByRole('button', { name: 'Actualizar testimonios' }).press('Enter');
  await expect(publicadas.getByRole('alert')).toHaveText('No se pudieron cargar las historias publicadas.');
  await publicadas.getByRole('button', { name: 'Actualizar testimonios' }).press('Enter');
  await expect(publicadas.getByText('Las historias aprobadas aparecerán aquí.')).toBeVisible();
  const [columnaIzquierda, columnaDerecha] = await Promise.all([pendientes.boundingBox(), publicadas.boundingBox()]);
  expect(columnaDerecha.x).toBeGreaterThan(columnaIzquierda.x);
  await expect(page.getByRole('img', { name: 'Foto 1 de la historia de Luna' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('testimonios-escritorio.png'), fullPage: true });
  await page.setViewportSize({ width: 834, height: 1112 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(834);
  await page.screenshot({ path: testInfo.outputPath('testimonios-tableta.png'), fullPage: true });

  const historias = page.getByRole('link', { name: 'Revisar historias de adopción', includeHidden: true });
  await expect(historias).toHaveAttribute('aria-description', '2 pendientes de revisión');
  const tarjetaNube = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Nube' }) });
  const motivo = tarjetaNube.getByRole('textbox', { name: /Motivo del rechazo/ });
  const rechazar = tarjetaNube.getByRole('button', { name: 'Rechazar historia' });
  await rechazar.press('Enter');
  await expect(motivo).toHaveAccessibleDescription('Escribe el motivo del rechazo antes de continuar.');
  await expect(motivo).toBeFocused();
  expect(decisiones).toHaveLength(0);
  await motivo.fill('La foto muestra datos personales.');
  await rechazar.press('Enter');
  await expect(pendientes.getByRole('alert')).toHaveText('No se guardó la revisión. Intenta de nuevo.');
  await expect(motivo).toHaveValue('La foto muestra datos personales.');
  const actualizarPendientes = pendientes.getByRole('button', { name: 'Actualizar pendientes' });
  await actualizarPendientes.press('Enter');
  await expect(actualizarPendientes).toBeEnabled();
  await expect(motivo).toHaveValue('La foto muestra datos personales.');
  await rechazar.press('Enter');
  await expect(page.getByText('La historia de Nube fue rechazada.')).toBeVisible();
  await expect(historias).toHaveAttribute('aria-description', '1 pendiente de revisión');

  await expect(page.getByRole('img', { name: 'Foto 1 de la historia de Luna' })).toBeVisible();
  expect(fotoPrivadaConsultada).toBe(true);
  await pendientes.getByRole('button', { name: 'Aprobar y publicar' }).press('Enter');
  await expect(pendientes.getByRole('heading', { name: 'Historias pendientes de revisión' })).toBeFocused();
  await expect(page.getByText('No hay historias pendientes de revisión.')).toBeVisible();
  await expect(historias).not.toHaveAttribute('aria-description', /pendientes de revisión/);
  await publicadas.getByRole('button', { name: 'Destacar en el perfil público' }).press('Enter');
  await expect(publicadas.getByRole('button', { name: 'Quitar del perfil público' })).toBeFocused();
  await expect(publicadas.getByText('Destacada', { exact: true })).toBeVisible();
  await page.reload();
  await expect(publicadas.getByText('Destacada', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath('testimonios-movil.png'), fullPage: true });
  await publicadas.getByRole('button', { name: 'Quitar del perfil público' }).press('Enter');
  await expect(publicadas.getByRole('article', { name: 'Luna' })).toBeVisible();
  await expect(publicadas.getByText('Destacada', { exact: true })).toHaveCount(0);
  expect(cambiosDestacado).toBe(2);
  expect(decisiones).toEqual([
    [`${api}22/revisar/`, { decision: 'RECHAZAR', motivo: 'La foto muestra datos personales.' }],
    [`${api}21/revisar/`, { decision: 'APROBAR', motivo: '' }],
  ]);
});
