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

  await page.clock.install();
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
