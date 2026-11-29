import { expect, test } from '@playwright/test';

test('Mensajes recupera el hilo sin volver a cargar la lista en cada sondeo', async ({ page }) => {
  const base = '/api/mensajeria/conversaciones/';
  const reply = { token: 'sesion-sintetica', expiresIn: 3600, user: { id: '7', correo: 'prueba@example.test', rol: 'ADOPTANTE' } };
  const conversation = {
    id: 42, solicitud_id: null, mascota_id: null, mascota: 'Consulta general', nombre_contacto: 'Refugio de prueba',
    no_leidos: 0, promedio_respuesta_horas: null, ultimo_mensaje: null,
    bloqueada: false, bloqueada_por_mi: false, puede_enviar: true,
  };
  let lists = 0;
  let threads = 0;
  let polls = 0;
  let readWrites = 0;
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const send = (json, status = 200) => route.fulfill({ status, json });
    switch (url.pathname) {
      case '/api/auth/refresh': return send(reply);
      case '/api/auth/me': return send(reply.user);
      case '/api/acceso/notificaciones/': return send({ results: [], no_leidas: 0 });
      case '/api/acceso/notificaciones/eventos/': return route.fulfill({ status: 204 });
      case base + 'no-leidos/': return send({ no_leidos: 0 });
      case base:
        expect(url.searchParams.get('resumen')).toBe('1');
        lists++;
        return send([conversation]);
      case base + '42/':
        threads++;
        if (threads === 1) return send({ detail: 'No se pudo comprobar la sesión. Intenta nuevamente.' }, 503);
        return send({
          conversacion: { ...conversation, promedio_respuesta_horas: 1.2 },
          mensajes: [{ id: 1, propio: false, texto: 'Mensaje de prueba', creado_en: '2026-11-24T10:00:00Z', adjuntos: [] }],
        });
      case base + '42/mensajes/':
        polls++;
        expect(url.searchParams.get('despues_de_id')).toBe('1');
        return send({ mensajes: [], leidos_hasta_id: null });
      case base + '42/leer/':
        readWrites++;
        return route.fulfill({ status: 204 });
      default: return send([]);
    }
  });

  const initialTime = new Date('2026-11-28T15:00:00Z');
  await page.clock.install({ time: initialTime });
  await page.clock.pauseAt(new Date(initialTime.getTime() + 1000));
  await page.goto('/adoptante/mensajes');
  await expect(page.getByText('Volviendo a intentar cargar la conversación…')).toBeVisible();
  const initialLists = lists;
  await page.clock.runFor(2100);
  await expect(page.getByText('Mensaje de prueba', { exact: true })).toBeVisible();
  await expect(page.getByText('No se pudo comprobar la sesión. Intenta nuevamente.')).toHaveCount(0);
  await page.clock.runFor(2100);
  await expect.poll(() => polls).toBe(1);
  expect(threads).toBe(2);
  expect(lists).toBe(initialLists);
  expect(readWrites).toBe(0);
  await page.clock.runFor(12500);
  await expect.poll(() => lists).toBe(initialLists + 1);
});

for (const viewport of [{ width: 1440, height: 960 }, { width: 390, height: 844 }]) {
  test(`tarjetas y formularios de Mensajes del albergue a ${viewport.width} px`, async ({ page }, testInfo) => {
    const base = '/api/mensajeria/conversaciones/';
    const session = { token: 'sesion-sintetica', expiresIn: 3600, user: { id: '7', correo: 'albergue@example.test', rol: 'ALBERGUE' } };
    const message = { id: 1, propio: false, texto: 'Hola, me interesa la adopción de Nube.', creado_en: '2026-11-27T11:00:00Z', adjuntos: [] };
    const first = {
      id: 41, solicitud_id: null, mascota: 'Consulta general', nombre_contacto: 'Adoptante',
      no_leidos: 0, promedio_respuesta_horas: null, ultimo_mensaje: null,
      bloqueada: false, bloqueada_por_mi: false, puede_enviar: true,
    };
    const second = {
      ...first, id: 42, mascota: 'Nube', solicitud_id: 22, no_leidos: 2, ultimo_mensaje: message,
    };
    const messages = [message];
    let welcome = 'Bienvenido a nuestro albergue.';
    let sends = 0;
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      const request = route.request();
      const send = json => route.fulfill({ json });
      switch (path) {
        case '/api/auth/refresh': return send(session);
        case '/api/albergue/alertas-compatibilidad': return send({ results: [], no_leidas: 0 });
        case '/api/mensajeria/bienvenida/':
          if (request.method() === 'PUT') welcome = request.postDataJSON().texto;
          return send({ texto: welcome });
        case base + 'no-leidos/': return send({ no_leidos: 2 });
        case base: return send([first, second]);
        case base + '41/': return send({ conversacion: first, mensajes: [] });
        case base + '42/': return send({ conversacion: second, mensajes: messages });
        case base + '42/leer/': return route.fulfill({ status: 204 });
        case base + '41/mensajes/':
        case base + '42/mensajes/':
          if (request.method() === 'POST') {
            sends++;
            expect(request.postData()).toContain('Podemos coordinar una visita.');
            messages.push({ ...message, id: 2, propio: true, texto: 'Podemos coordinar una visita.' });
            return route.fulfill({ status: 201, json: messages.at(-1) });
          }
          return send({ mensajes: [], leidos_hasta_id: null });
        default: return send({ results: [], count: 0 });
      }
    });

    await page.setViewportSize(viewport);
    await page.goto('/albergue/mensajes');
    const nav = page.getByRole('navigation', { name: 'Conversaciones' });
    const inactive = nav.getByRole('button', { name: /Nube · Solicitud #22/ });
    await expect(page.getByText('Aún no hay mensajes en esta conversación.')).toBeVisible();
    await expect(nav.getByRole('button', { name: /Consulta general/ })).toHaveAttribute('aria-current', 'true');
    await expect(inactive).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(inactive.locator('.chat-directo-list__unread')).toBeVisible();

    await inactive.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(inactive).toBeFocused();
    await expect(inactive).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/albergue/mensajes/42');
    await expect(inactive).toHaveAttribute('aria-current', 'true');
    await expect(inactive).toHaveCSS('background-color', 'rgb(231, 244, 236)');
    const threadHeading = page.getByRole('heading', { name: 'Adoptante · Nube · Solicitud #22' });
    await expect(threadHeading).toBeVisible();
    await expect(inactive.locator('.chat-directo-list__unread')).toHaveCount(0);
    const [listBox, threadBox] = await Promise.all([nav.boundingBox(), threadHeading.boundingBox()]);
    if (viewport.width > 1000) expect(threadBox.x).toBeGreaterThan(listBox.x + listBox.width);
    else expect(threadBox.y).toBeGreaterThan(listBox.y + listBox.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const cdp = await page.context().newCDPSession(page);
    await expect(nav).toHaveCSS('backdrop-filter', 'blur(8px)');
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    await expect(nav).toHaveCSS('background-color', 'rgb(244, 251, 247)');
    await expect(nav).toHaveCSS('backdrop-filter', 'none');
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    await cdp.detach();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath('mensajes-albergue.png'), fullPage: true });

    const sendButton = page.getByRole('button', { name: 'Enviar', exact: true });
    await expect(sendButton).toBeDisabled();
    const composer = page.getByLabel('Mensaje', { exact: true });
    await composer.fill('Podemos coordinar una visita.');
    await sendButton.click();
    await expect(page.getByText('Podemos coordinar una visita.', { exact: true })).toBeVisible();
    await expect(composer).toBeEmpty();
    expect(sends).toBe(1);
    await page.getByText('Mensaje de bienvenida automática', { exact: true }).click();
    await page.getByLabel('Texto que recibirán los adoptantes al abrir el chat').fill('Gracias por contactarnos.');
    await page.getByRole('button', { name: 'Guardar bienvenida' }).click();
    await expect(page.getByText(/Mensaje de bienvenida guardado/)).toBeVisible();
    expect(welcome).toBe('Gracias por contactarnos.');
  });
}

for (const role of ['ALBERGUE', 'ADOPTANTE']) {
  test(`lectura sincroniza ambos contadores en ${role} sin volver a pedir la lista`, async ({ page }) => {
    const workspace = role === 'ALBERGUE' ? '/albergue' : '/adoptante';
    const base = '/api/mensajeria/conversaciones/';
    const session = { token: 'lectura-prueba', expiresIn: 3600, user: { id: '7', correo: 'lectura@example.test', rol: role } };
    const message = { id: 10, propio: false, texto: 'Primer mensaje visible', creado_en: '2026-11-27T11:00:00Z', adjuntos: [] };
    const later = { ...message, id: 11, texto: 'Nuevo mensaje durante el chat' };
    const chat = {
      id: 42, solicitud_id: null, mascota: 'Consulta general', nombre_contacto: 'Contacto de prueba',
      no_leidos: 2, promedio_respuesta_horas: null, ultimo_mensaje: message,
      bloqueada: false, bloqueada_por_mi: false, puede_enviar: true,
    };
    let lists = 0, totals = 0, addMessage = false;
    const cursors = [];
    let releaseRead, releaseOldTotal;
    const readGate = new Promise(resolve => { releaseRead = resolve; });
    const oldTotalGate = new Promise(resolve => { releaseOldTotal = resolve; });
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      const send = json => route.fulfill({ json });
      switch (url.pathname) {
        case '/api/auth/refresh': return send(session);
        case base + 'no-leidos/':
          totals++;
          if (totals === 2) await oldTotalGate;
          return send({ no_leidos: cursors.length > 1 ? 1 : 3 });
        case base:
          lists++;
          return send([chat, { ...chat, id: 43, nombre_contacto: 'Otra conversación', no_leidos: 1 }]);
        case base + '42/': return send({ conversacion: chat, mensajes: [message] });
        case base + '42/mensajes/':
          return send({ mensajes: addMessage && url.searchParams.get('despues_de_id') === '10' ? [later] : [], leidos_hasta_id: null });
        case base + '42/leer/':
          expect(url.searchParams.get('resumen')).toBe('1');
          cursors.push(route.request().postDataJSON().hasta_id);
          if (cursors.length === 1) await readGate;
          return send({ no_leidos: 0, total_no_leidos: 1 });
        case '/api/mensajeria/bienvenida/': return send({ texto: '' });
        default: return send({ results: [], no_leidas: 0, count: 0 });
      }
    });
    try {
      await page.setViewportSize({ width: 1440, height: 960 });
      if (role === 'ADOPTANTE') {
        await page.addInitScript(() => {
          Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        });
      }
      await page.goto(workspace + '/mensajes/42');
      const conversations = page.getByRole('navigation', { name: 'Conversaciones' });
      const current = conversations.getByRole('button', { name: /Contacto de prueba/ });
      const other = conversations.getByRole('button', { name: /Otra conversación/ });
      const lateral = page.locator('#workspace-navigation').getByRole('link', { name: 'Mensajes', exact: true });
      await expect(current).toHaveAccessibleName(/2 sin leer/);
      await expect(page.getByText(message.texto, { exact: true }).last()).toBeVisible();
      if (role === 'ADOPTANTE') {
        expect(cursors).toEqual([]);
        await page.evaluate(() => {
          Object.defineProperty(document, 'hidden', { value: false, configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      await expect(lateral).toHaveAccessibleDescription('3 sin leer');
      await expect.poll(() => cursors).toEqual([10]);
      // A global count started before the confirmation must not restore the old badge.
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect.poll(() => totals).toBe(2);

      const started = performance.now();
      releaseRead();
      await expect(current).not.toHaveAccessibleName(/sin leer/);
      await expect(lateral).toHaveAccessibleDescription('1 sin leer');
      const elapsed = Math.round(performance.now() - started);
      console.log(`${role}: actualización de ambos contadores tras liberar la confirmación, ${elapsed} ms`);
      expect(elapsed).toBeLessThan(1200);
      const stale = page.waitForResponse(response => response.url().includes('no-leidos/'));
      releaseOldTotal();
      await stale;
      await expect(lateral).toHaveAccessibleDescription('1 sin leer');
      await expect(other).toHaveAccessibleName(/1 sin leer/);

      const arrival = performance.now();
      addMessage = true;
      await expect(page.getByText(later.texto, { exact: true })).toBeVisible();
      await expect.poll(() => cursors).toEqual([10, 11]);
      console.log(`${role}: nuevo mensaje renderizado y confirmación enviada en ${Math.round(performance.now() - arrival)} ms`);
      expect(performance.now() - arrival).toBeLessThan(4000);
      expect(lists).toBe(1);
      expect(totals).toBe(2);
    } finally {
      releaseRead();
      releaseOldTotal();
    }
  });
}
