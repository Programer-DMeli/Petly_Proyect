import { expect, test } from '@playwright/test';

async function ingresar(page, rol, responder) {
  const usuario = { id: rol === 'ADOPTANTE' ? '12' : '7', correo: 'cuenta@example.test', rol };
  const sesion = { token: 'resena-prueba', expiresIn: 3600, user: usuario };
  let conectado = false;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/refresh') return route.fulfill(conectado ? { json: sesion } : { status: 401 });
    if (path === '/api/auth/login') {
      conectado = true;
      return route.fulfill({ json: sesion });
    }
    if (path === '/api/auth/logout') {
      conectado = false;
      return route.fulfill({ status: 204 });
    }
    if (path === '/api/auth/me') return route.fulfill({ json: usuario });
    return responder(route, path);
  });
  async function iniciarSesion() {
    await page.goto('/acceso');
    await page.getByLabel('Correo electrónico', { exact: true }).fill(usuario.correo);
    await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(rol === 'ADOPTANTE' ? '/adoptante/elegir-albergue' : '/albergue');
  }
  await iniciarSesion();
  return iniciarSesion;
}

for (const width of [390, 1440]) {
  test(`el adoptante reseña al albergue elegido desde su perfil público a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 920 });
    const albergues = [
      { id: 9, nombre: 'Patitas y Sonrisas', direccion: 'Av. Lima', descripcion: 'Albergue de prueba.', activo: true,
        mascotas_disponibles: 4, mascotas_en_albergue: 4 },
      { id: 10, nombre: 'Refugio MisCorazones', direccion: 'Av. Ica', descripcion: 'Segundo albergue.', activo: true,
        mascotas_disponibles: 2, mascotas_en_albergue: 11 },
    ];
    let resena;
    let resenaAdopcion;
    let cierreValidado = false;
    let envios = 0;
    const resumen = id => {
      const resenas = id === 9 ? [resena, resenaAdopcion].filter(Boolean) : [];
      const total = resenas.length;
      const promedio = total ? resenas.reduce((suma, valor) => suma + valor.calificacion, 0) / total : 0;
      return { albergue_id: id, promedio, total, resenas };
    };
    const volverAIngresar = await ingresar(page, 'ADOPTANTE', (route, path) => {
      const url = new URL(route.request().url());
      const send = (json, status = 200) => route.fulfill({ status, json });
      if (path === '/api/catalogo/albergues') {
        expect(url.searchParams.get('incluirConteos')).toBe('true');
        return send(albergues);
      }
      if (path === '/api/catalogo' || path.endsWith('/mascotas')) return send({ items: [], total: 0 });
      const match = path.match(/^\/api\/albergues\/(9|10)\/(publico\/|resenas(?:\/mi-resena)?)$/);
      if (!match) return send({ results: [], next: null, no_leidas: 0 });
      const id = Number(match[1]);
      if (match[2] === 'publico/') return send(albergues.find(item => item.id === id));
      if (match[2] === 'resenas/mi-resena') {
        if (url.searchParams.get('tipo') === 'DIRECTA') {
          return send({ registrada: id === 9 && !!resena, calificacion: id === 9 ? resena?.calificacion ?? null : null,
            comentario: id === 9 ? resena?.comentario : undefined });
        }
        expect(url.searchParams.get('consultarElegibilidad')).toBe('true');
        return send({ registrada: id === 9 && !!resenaAdopcion, calificacion: resenaAdopcion?.calificacion ?? null,
          elegible: id === 9 && cierreValidado });
      }
      if (route.request().method() === 'POST') {
        expect(id).toBe(9);
        if (url.searchParams.get('tipo') !== 'DIRECTA') {
          expect(cierreValidado).toBe(true);
          expect(route.request().postDataJSON()).toEqual({ calificacion: 5, comentario: 'Adoptamos con su ayuda.' });
          resenaAdopcion = { id: 2, tipo: 'ADOPCION', ...route.request().postDataJSON(), creado_en: '2026-11-30T13:00:00Z' };
          return send(resumen(id), 201);
        }
        expect(route.request().postDataJSON()).toEqual({ calificacion: 3, comentario: 'Nos orientaron en cada paso.' });
        envios++;
        if (envios === 1) return send({ detail: 'Comprobación de reintento.' }, 503);
        resena = { id: 1, tipo: 'DIRECTA', ...route.request().postDataJSON(), creado_en: '2026-11-30T12:00:00Z' };
        return send(resumen(id), 201);
      }
      return send(resumen(id));
    });

    const card = name => page.getByRole('article', { name: '', exact: true })
      .filter({ has: page.getByRole('heading', { name, exact: true }) });
    const nav = () => page.getByRole('navigation', { name: 'Navegación del adoptante' });
    const menu = page.getByRole('button', { name: 'Abrir menú de navegación' });
    const enlace = () => nav().getByRole('link', { name: 'Ver perfil público del albergue' });
    const accederPerfil = async id => {
      if (width < 1180) await menu.click();
      await expect(enlace()).toHaveAttribute('href', `/albergues/${id}`);
      await enlace().press('Enter');
      await expect(page).toHaveURL(`/albergues/${id}`);
    };

    await expect(card(albergues[0].nombre)).toContainText('Sin reseñas');
    await expect(card(albergues[0].nombre)).toContainText(/4\s*mascotas disponibles\s*4\s*Cantidad de mascotas/);
    await expect(card(albergues[1].nombre)).toContainText(/2\s*mascotas disponibles\s*11\s*Cantidad de mascotas/);
    await page.getByRole('region', { name: 'Albergues disponibles' }).screenshot({ path: testInfo.outputPath('selector-conteos.png') });
    await page.getByRole('link', { name: `Ver albergue ${albergues[0].nombre}` }).click();
    await expect(page).toHaveURL('/adoptante/albergue/9');
    await accederPerfil(9);
    const seccion = page.getByRole('region', { name: `Reseñas de ${albergues[0].nombre}` });
    const form = seccion.getByRole('form', { name: 'Comparte tu opinión directa' });
    await expect(seccion.getByText(/Disponible cuando el albergue valide/)).toBeVisible();
    await expect(seccion.getByRole('button', { name: 'Escribir reseña de adopción' })).toHaveCount(0);
    const publicadas = seccion.getByRole('region', { name: 'Reseñas publicadas' });
    const estrella = form.getByRole('radio', { name: '3 estrellas' });
    await form.getByRole('radio', { name: '2 estrellas' }).press('Space');
    await page.keyboard.press('ArrowRight');
    await expect(estrella).toBeChecked();
    await form.getByLabel('Tu comentario').fill('  Nos orientaron en cada paso.  ');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await form.screenshot({ path: testInfo.outputPath('formulario-resena.png') });

    await form.getByRole('button', { name: 'Enviar opinión', exact: true }).click();
    await expect(form.getByRole('alert')).toContainText('Comprobación de reintento.');
    await expect(estrella).toBeChecked();
    await expect(form.getByLabel('Tu comentario')).toHaveValue('  Nos orientaron en cada paso.  ');
    await form.getByRole('button', { name: 'Enviar opinión', exact: true }).click();
    await expect(seccion.getByText('Opinión registrada')).toBeVisible();
    await expect(publicadas.getByText('Nos orientaron en cada paso.')).toBeVisible();
    await expect(publicadas.getByText('Opinión directa', { exact: true })).toBeVisible();
    await expect(seccion.getByText('1 reseña', { exact: true })).toBeVisible();
    expect(envios).toBe(2);

    await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL('/acceso');
    await volverAIngresar();
    await expect(card(albergues[0].nombre)).toContainText('1 reseña');
    await expect(card(albergues[0].nombre)).toContainText(/3[.,]0/);
    cierreValidado = true;
    await page.getByRole('link', { name: `Ver albergue ${albergues[0].nombre}` }).click();
    await accederPerfil(9);
    await expect(seccion.getByText('Opinión registrada')).toBeVisible();
    await expect(seccion.locator('.shelter-review-form--saved')).toContainText('Nos orientaron en cada paso.');
    await expect(form).toHaveCount(0);
    await seccion.getByRole('button', { name: 'Escribir reseña de adopción' }).click();
    const adopcion = page.getByRole('dialog', { name: 'Calificar y opinar' });
    await adopcion.getByRole('radio', { name: '5 estrellas' }).press('Space');
    await adopcion.getByLabel('Tu opinión').fill('Adoptamos con su ayuda.');
    await adopcion.getByRole('button', { name: 'Publicar reseña' }).click();
    await expect(publicadas.getByText('Adopción con cierre validado')).toBeVisible();
    await expect(seccion.getByText('2 reseñas', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
    await page.getByRole('link', { name: 'Cambiar albergue' }).click();
    await expect(card(albergues[0].nombre)).toContainText('2 reseñas');
    await expect(card(albergues[0].nombre)).toContainText(/4[.,]0/);
    await expect(card(albergues[1].nombre)).toContainText('Sin reseñas');
    await page.getByRole('link', { name: `Ver albergue ${albergues[1].nombre}` }).click();
    await expect(page).toHaveURL('/adoptante/catalogo');
    await accederPerfil(10);
    await expect(page.getByText(/Disponible cuando el albergue valide/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enviar opinión', exact: true })).toBeVisible();
    await expect(page.getByText('Nos orientaron en cada paso.')).toHaveCount(0);
  });
}

async function navegar(page, ruta) {
  await page.evaluate(path => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, ruta);
}

test('el adoptante ve el cierre, envía su opinión y recupera su reseña al regresar', async ({ page }) => {
  let cerradoEn = null;
  let registrada = null;
  let consultas = 0;
  const historial = '/adoptante/solicitudes/42';
  await ingresar(page, 'ADOPTANTE', (route, path) => {
    if (path === '/api/solicitudes/42/seguimiento') return route.fulfill({
      json: { solicitudId: 42, estadoActual: 'ENTREGADA', eventos: [], albergueId: 9, cerradoEn },
    });
    if (path === '/api/albergues/9/resenas/mi-resena') {
      consultas++;
      return route.fulfill({ json: { registrada: registrada !== null, calificacion: registrada?.calificacion ?? null } });
    }
    if (path === '/api/albergues/9/resenas' && route.request().method() === 'POST') {
      expect(cerradoEn).not.toBeNull();
      expect(registrada).toBeNull();
      registrada = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { total: 1 } });
    }
    return route.fulfill({ json: { results: [], next: null } });
  });
  await navegar(page, historial);
  await expect(page.getByText('Expediente de adopción abierto')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Opiniones y reseñas' })).toHaveCount(0);
  expect(consultas).toBe(0);

  cerradoEn = '2026-11-24T10:00:00-05:00';
  await page.getByRole('button', { name: 'Actualizar historial' }).click();
  await expect(page.getByText('Cierre de adopción validado')).toBeVisible();
  await page.getByRole('button', { name: 'Opiniones y reseñas' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Calificar y opinar' });
  await dialogo.getByRole('radio', { name: '4 estrellas' }).press('Space');
  await dialogo.getByLabel('Tu opinión').fill('Atención amable durante todo el proceso.');
  await dialogo.getByRole('button', { name: 'Publicar reseña' }).click();
  await expect(page.getByText('Reseña registrada')).toBeVisible();
  expect(registrada).toEqual({ calificacion: 4, comentario: 'Atención amable durante todo el proceso.' });

  await page.getByRole('link', { name: 'Volver a Mis solicitudes' }).click();
  await expect(page.getByRole('heading', { name: 'Seguimiento de solicitud' })).toHaveCount(0);
  const consultasPrevias = consultas;
  await navegar(page, historial);
  await expect(page.getByText('Reseña registrada')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Opiniones y reseñas' })).toHaveCount(0);
  expect(consultas).toBeGreaterThan(consultasPrevias);
});

test('el albergue abre su perfil desde el menú y las opiniones se muestran en la ficha pública', async ({ page }) => {
  const foto = '/foto-albergue-prueba.png';
  await page.route('**' + foto, route => route.fulfill({
    contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=', 'base64'),
  }));
  const perfil = {
    id: 9, nombre: 'Refugio Nube', descripcion: 'Cuidamos a animales rescatados.',
    email: 'contacto@example.test', direccion: 'Av. Lima', activo: true,
    foto_url: new URL(foto, 'http://localhost:5173').href,
  };
  let consultasResenas = 0;
  await ingresar(page, 'ALBERGUE', (route, path) => {
    if (path === '/api/albergues/mi-perfil/' || path === '/api/albergues/9/publico/') {
      return route.fulfill({ json: perfil });
    }
    if (path === '/api/albergues/9/resenas') {
      consultasResenas++;
      return route.fulfill({ json: { promedio: 4, total: 1, resenas: [
        { id: 1, calificacion: 4, comentario: 'Atención amable.', creado_en: '2026-11-24T10:00:00' },
      ] } });
    }
    return route.fulfill({ json: { results: [], next: null } });
  });
  const menu = page.getByRole('button', { name: 'Abrir menú de navegación' });
  if (await menu.isVisible()) await menu.click();
  const nav = page.getByRole('navigation', { name: 'Navegación del albergue' });
  await expect(nav.getByRole('link', { name: 'Reseñas recibidas' })).toHaveCount(0);
  const enlace = nav.getByRole('group', { name: 'Mi albergue' }).getByRole('link', { name: 'Perfil del albergue' });
  await enlace.press('Enter');
  await expect(page).toHaveURL('/albergue/perfil');
  await expect(page.getByRole('heading', { name: 'Refugio Nube' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Foto de Refugio Nube' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Editar datos' })).toHaveAttribute('href', '/albergue?seccion=datos');
  await expect(page.getByRole('link', { name: perfil.email })).toHaveAttribute('href', `mailto:${perfil.email}`);
  await expect(page.getByRole('heading', { name: 'Reseñas de Refugio Nube' })).toHaveCount(0);
  expect(consultasResenas).toBe(0);

  await page.getByRole('link', { name: 'Ver perfil público' }).click();
  await expect(page).toHaveURL('/albergues/9');
  await expect(page.getByRole('heading', { name: 'Reseñas de Refugio Nube' })).toBeVisible();
  await expect(page.getByText('Atención amable.')).toBeVisible();
  expect(consultasResenas).toBe(1);
});
