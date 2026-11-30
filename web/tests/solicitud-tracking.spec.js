import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Keep unrelated header requests isolated even when a real backend is running.
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: { detail: 'Sin fixture' } }));
  await page.route('**/api/auth/refresh', route => route.fulfill({ status: 401 }));
});

async function loginAsAdopter(page, path = '/acceso') {
  await page.route('http://localhost:8080/api/catalogo?**', route =>
    route.fulfill({ json: { items: [], total: 0 } })
  );
  await page.route('http://localhost:8080/api/catalogo/opciones', route =>
    route.fulfill({ json: { especies: [], tamanos: [], temperamentos: [] } })
  );
  await page.route('http://localhost:8080/api/perfil/favoritos', route => route.fulfill({ json: [] }));
  await page.route('http://localhost:8080/api/auth/login', route =>
    route.fulfill({ json: { token: 'token-de-prueba', expiresIn: 3600, user: { id: '17', correo: 'adoptante@example.com', rol: 'ADOPTANTE' } } })
  );
  await page.route('http://localhost:8080/api/auth/me', route =>
    route.fulfill({ json: { id: '17', correo: 'adoptante@example.com', rol: 'ADOPTANTE' } })
  );

  await page.goto(path);
  await expect(page).toHaveURL(/\/acceso$/);
  await page.getByLabel('Correo electrónico', { exact: true }).fill('adoptante@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  if (path !== '/acceso') {
    await expect(page).toHaveURL(/\/adoptante\/solicitudes\/42$/);
    return;
  }
  await expect(page).toHaveURL(/\/adoptante\/catalogo$/);
  await page.evaluate(() => {
    window.history.pushState({}, '', '/adoptante/solicitudes/42');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}

function event(id, type, label, date, previous = null, next = null, description = '') {
  return {
    id,
    tipo: type,
    tipo_display: label,
    estado_anterior: previous,
    estado_nuevo: next,
    descripcion: description,
    ocurrido_en: date,
  };
}

test('el aviso de cuenta de albergue habilitada abre Login y sigue disponible al entrar', async ({ page }) => {
  const titulo = 'Tu cuenta de albergue ya está habilitada';
  const fecha = '2026-11-29T17:00:00-05:00';
  const aviso = {
    id: 7, tipo: 'ALTA_ALBERGUE_APROBADA', titulo, solicitud_alta_id: 12,
    mensaje: 'Inicia sesión con tu cuenta de Petly para ingresar al panel de tu albergue.',
    ocurrido_en: fecha,
  };
  let aprobada = false;
  let leida = false;
  let emitir;
  const cambio = new Promise(resolve => { emitir = resolve; });
  await page.route('**/api/auth/login', route => route.fulfill({
    json: { token: aprobada ? 'albergue-prueba' : 'adoptante-prueba', expiresIn: 3600,
      user: { id: '17', correo: 'solicitante@example.test', rol: aprobada ? 'ALBERGUE' : 'ADOPTANTE' } },
  }));
  await page.route('**/api/acceso/notificaciones/eventos/', async route => {
    await cambio;
    await route.fulfill({ contentType: 'text/event-stream',
      body: 'event: sincronizar\ndata: {}\n\nevent: albergue-habilitado\ndata: {}\n\n' });
  });
  await page.route('**/api/acceso/notificaciones/', route => {
    const albergue = route.request().headers().authorization === 'Bearer albergue-prueba';
    return route.fulfill({ json: {
      no_leidas: albergue && !leida ? 1 : 0,
      results: albergue ? [{ ...aviso, leido_en: leida ? fecha : null }] : [],
    } });
  });
  await page.route('**/api/albergue/alertas-compatibilidad', route =>
    route.fulfill({ status: 503, json: { detail: 'Compatibilidad temporalmente ocupada' } }));
  await page.route('**/api/acceso/notificaciones/7/leer/', route => {
    leida = true;
    return route.fulfill({ json: { ...aviso, leido_en: fecha } });
  });
  async function entrar() {
    await page.getByLabel('Correo electrónico', { exact: true }).fill('solicitante@example.test');
    await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  }
  try {
    await page.goto('/acceso');
    await entrar();
    await expect(page).toHaveURL('/adoptante/catalogo');
    await expect(page.getByRole('button', { name: 'Avisos', exact: true })).toBeVisible();
    aprobada = true;
    emitir();
    await page.getByRole('button', { name: 'Avisos, 1 sin leer' }).press('Enter');
    await page.getByRole('button', { name: /Tu cuenta de albergue ya está habilitada.*Iniciar sesión/ }).press('Enter');
    await expect(page).toHaveURL('/acceso');
    await expect(page.getByText(titulo, { exact: false })).toBeVisible();
    await entrar();
    await expect(page).toHaveURL('/albergue');
    await page.getByRole('button', { name: 'Avisos, 1 sin leer' }).click();
    await page.getByRole('button', { name: /Tu cuenta de albergue ya está habilitada.*Abrir panel del albergue/ }).click();
    await expect(page.getByRole('button', { name: 'Avisos', exact: true })).toBeVisible();
    expect(leida).toBe(true);
  } finally {
    emitir();
  }
});

test('el aviso de una mascota nueva abre su ficha y se marca como leído', async ({ page }) => {
  const fecha = '2026-11-24T10:00:00-05:00';
  let leido = false;
  await page.route('**/api/solicitudes/42/seguimiento', route =>
    route.fulfill({ json: { solicitudId: 42, estadoActual: 'PENDIENTE', eventos: [] } }));
  await page.route('**/api/acceso/notificaciones/', route => route.fulfill({
    json: {
      no_leidas: leido ? 0 : 1,
      results: [{
        id: 18, tipo: 'NUEVA_MASCOTA', titulo: 'Nueva mascota disponible', mascota_id: 71,
        mascota_nombre: 'Polo', albergue_nombre: 'Refugio Nube', solicitud_id: null,
        mensaje: 'Un albergue publicó una mascota disponible para adopción.',
        ocurrido_en: fecha, leido_en: leido ? fecha : null,
      }],
    },
  }));
  await page.route('**/api/acceso/notificaciones/18/leer/', route => {
    expect(route.request().method()).toBe('POST');
    leido = true;
    return route.fulfill({ json: { id: 18, leido_en: fecha } });
  });

  await loginAsAdopter(page);
  await page.getByRole('button', { name: 'Avisos, 1 sin leer' }).click();
  await page.getByRole('button', { name: /Nueva mascota disponible.*Polo/ }).click();
  await expect(page).toHaveURL(/\/adoptante\/catalogo\/71$/);
  await expect(page.getByRole('button', { name: 'Avisos', exact: true })).toBeVisible();
  expect(leido).toBe(true);
});

test('el seguimiento ordena los eventos y actualiza el estado y el evento más reciente', async ({ page }) => {
  let requests = 0;
  let updated = false;
  await page.route('http://localhost:8080/api/solicitudes/42/seguimiento', route => {
    requests += 1;
    const payload = !updated
      ? {
          solicitudId: 42,
          estadoActual: 'OBSERVADA',
          eventos: [
            event(2, 'OBSERVADA', 'Solicitud observada', '2026-10-24T10:00:00Z', 'PENDIENTE', 'OBSERVADA', 'Coordinar visita.'),
            event(1, 'SOLICITUD_CREADA', 'Solicitud creada', '2026-10-24T09:00:00Z', null, 'PENDIENTE'),
          ],
        }
      : {
          solicitudId: 42,
          estadoActual: 'APROBADA',
          eventos: [
            event(3, 'APROBADA', 'Solicitud aprobada', '2026-10-24T11:00:00Z', 'OBSERVADA', 'APROBADA'),
            event(2, 'OBSERVADA', 'Solicitud observada', '2026-10-24T10:00:00Z', 'PENDIENTE', 'OBSERVADA', 'Coordinar visita.'),
            event(1, 'SOLICITUD_CREADA', 'Solicitud creada', '2026-10-24T09:00:00Z', null, 'PENDIENTE'),
          ],
        };
    return route.fulfill({ json: payload });
  });

  let consultasFotos = 0;
  await page.route('**/api/acceso/solicitudes/42/fotos-hogar/', route => {
    consultasFotos++;
    return route.fulfill({ json: [] });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAsAdopter(page);

  const timeline = page.locator('ol.tracking-timeline');
  await expect(timeline.locator('li strong')).toHaveText([
    'Solicitud creada',
    'Solicitud observada',
  ]);
  const pagina = page.getByRole('region', { name: 'Seguimiento de solicitud' });
  const hero = pagina.locator('header img');
  await expect(hero).toBeVisible();
  await expect.poll(() => hero.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  const resumen = pagina.getByRole('region', { name: 'Solicitud #42' });
  await expect(resumen.locator('time')).toHaveAttribute('datetime', '2026-10-24T09:00:00Z');
  const fotos = pagina.getByRole('region', { name: 'Fotos privadas del hogar' });
  expect((await fotos.boundingBox()).x).toBeGreaterThan((await timeline.boundingBox()).x);
  expect(consultasFotos).toBe(0);
  await fotos.getByRole('button', { name: 'Consultar fotos privadas del hogar' }).press('Enter');
  await expect(fotos.getByText('Sin fotos del hogar.')).toBeVisible();
  expect(consultasFotos).toBe(1);

  await page.setViewportSize({ width: 390, height: 850 });
  expect((await fotos.boundingBox()).y).toBeGreaterThan((await timeline.boundingBox()).y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const initialRequests = requests;
  updated = true;
  await page.getByRole('button', { name: 'Actualizar historial', exact: true }).click();
  await expect(page.getByText('Aprobada', { exact: true })).toBeVisible();
  await expect(timeline.locator('li strong')).toHaveText([
    'Solicitud creada',
    'Solicitud observada',
    'Solicitud aprobada',
  ]);
  await expect(timeline.locator('li').last()).toHaveClass(/tracking-timeline__event--latest/);
  expect(requests).toBeGreaterThan(initialRequests);
});

test('el enlace de seguimiento vuelve a la solicitud tras iniciar sesión y muestra el historial vacío', async ({ page }) => {
  await page.route('http://localhost:8080/api/solicitudes/42/seguimiento', route =>
    route.fulfill({ json: { solicitudId: 42, estadoActual: 'PENDIENTE', eventos: [] } })
  );

  await loginAsAdopter(page, '/adoptante/solicitudes/42');

  await expect(page.getByText(/Aún no hay eventos registrados/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Actualizar historial', exact: true })).toBeVisible();
});

test('el adoptante puede reintentar cuando falla la consulta del historial', async ({ page }) => {
  let requests = 0;
  let recovered = false;
  await page.route('http://localhost:8080/api/solicitudes/42/seguimiento', route => {
    requests += 1;
    if (!recovered) return route.fulfill({ status: 503, json: { detail: 'Servicio temporalmente no disponible.' } });
    return route.fulfill({ json: { solicitudId: 42, estadoActual: 'PENDIENTE', eventos: [] } });
  });

  await loginAsAdopter(page);

  await expect(page.getByRole('alert')).toContainText('Servicio temporalmente no disponible.');
  const initialRequests = requests;
  recovered = true;
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByText(/Aún no hay eventos registrados/)).toBeVisible();
  expect(requests).toBeGreaterThan(initialRequests);
});

test('el rechazo actualiza el historial y la campana sin recargar', async ({ page }) => {
  const creada = event(1, 'SOLICITUD_CREADA', 'Solicitud creada', '2026-10-24T09:00:00Z');
  const rechazo = event(2, 'RECHAZADA', 'Solicitud rechazada', '2026-10-24T10:00:00Z',
    'PENDIENTE', 'RECHAZADA', 'Faltaba información.');
  let rechazada = false;
  await page.route('http://localhost:8080/api/solicitudes/42/seguimiento', route => route.fulfill({
    json: { solicitudId: 42, estadoActual: rechazada ? 'RECHAZADA' : 'PENDIENTE',
      eventos: rechazada ? [creada, rechazo] : [creada] },
  }));
  await page.route('http://localhost:8000/api/acceso/notificaciones/', route => route.fulfill({
    json: { no_leidas: rechazada ? 1 : 0, results: rechazada ? [{
      ...rechazo, titulo: 'Solicitud rechazada', mensaje: 'Revisa el motivo de la decisión.',
      solicitud_id: 42, mascota_nombre: 'Simba', leido_en: null,
    }] : [] },
  }));
  await loginAsAdopter(page, '/adoptante/solicitudes/42');
  await expect(page.locator('.tracking-badge')).toHaveText('Pendiente');
  await page.getByRole('button', { name: 'Avisos', exact: true }).click();
  await expect(page.getByText('No tienes avisos por ahora.')).toBeVisible();

  rechazada = true;
  await expect(page.locator('.tracking-badge')).toHaveText('Rechazada', { timeout: 10_000 });
  await expect(page.locator('.tracking-timeline')).toContainText('Faltaba información.');
  await expect(page.getByRole('button', { name: 'Avisos, 1 sin leer' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#workspace-notifications-menu')).toContainText('Solicitud rechazada');
});
