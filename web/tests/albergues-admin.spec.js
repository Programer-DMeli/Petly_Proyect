import { expect, test } from '@playwright/test';

const correoLargo = 'cuenta.propietaria.con.nombre.muy.largo.para.comprobar.el.ajuste@example.test';
const refugio = {
  id: 11, nombre: 'Refugio Huellas', activo: true, direccion: 'Lima', capacidad_maxima: 10,
  responsable_nombre: 'Ana Paredes', descripcion: 'Atención y rescate de mascotas.',
  propietario_correo: correoLargo, propietario_spring_id: 20,
  responsable_email: '', responsable_telefono: '', telefono: '', email: '',
  sitio_web: '', horario_atencion: '', infraestructura: [],
};
const segundo = {
  ...refugio, id: 12, nombre: 'Casa Animal', activo: false, direccion: '', descripcion: '',
  responsable_nombre: '', propietario_correo: '', propietario_spring_id: 21, capacidad_maxima: 1,
};

test('el administrador recibe el aviso de alta y el contador baja al revisar la solicitud', async ({ page }) => {
  const alta = {
    id: 17, correo: 'solicitante@example.test', estado: 'PENDIENTE', tiene_foto: false,
    actualizado_en: '2026-11-29T10:00:00Z', datos: { nombre: 'Refugio Nuevo', direccion: 'Lima' },
  };
  const aviso = {
    id: 5, solicitud_alta_id: alta.id, tipo: 'ALTA_ALBERGUE_RECIBIDA', titulo: 'Nueva solicitud de alta de albergue',
    mensaje: 'Refugio Nuevo envió una solicitud de alta.', ocurrido_en: alta.actualizado_en, leido_en: null,
  };
  let pendiente = false;
  let recibida = false;
  let leida = false;
  let seleccion;
  let emitir;
  const nueva = new Promise(resolve => { emitir = resolve; });

  await page.setViewportSize({ width: 390, height: 900 });
  await iniciarSesion(page, 'ADMIN', (url, responder, route) => {
    switch (url.pathname) {
      case '/api/acceso/notificaciones/eventos/':
        return nueva.then(() => route.fulfill({ contentType: 'text/event-stream',
          body: 'event: sincronizar\ndata: {}\n\nevent: avisos\ndata: {"solicitudes":[]}\n\n' }));
      case '/api/acceso/notificaciones/':
        return responder({ results: recibida ? [{ ...aviso, leido_en: leida ? aviso.ocurrido_en : null }] : [], no_leidas: recibida && !leida ? 1 : 0 });
      case '/api/acceso/notificaciones/5/leer/':
        expect(route.request().method()).toBe('POST');
        leida = true;
        return responder({ ...aviso, leido_en: aviso.ocurrido_en });
      case '/api/albergues/solicitudes-alta/pendientes/':
        return responder({ pendientes: pendiente ? 1 : 0 });
      case '/api/albergues/solicitudes-alta/':
        seleccion = url.searchParams.get('solicitud');
        return responder({ count: 1, next: null, results: [alta] });
      case '/api/albergues/solicitudes-alta/17/':
        expect(route.request().method()).toBe('PATCH');
        pendiente = false;
        return responder({ ...alta, estado: 'APROBADA', albergue_id: 20 });
      case '/api/albergues/':
        return responder({ count: 0, next: null, results: [] });
      case '/api/albergues/cuentas-disponibles/':
        return responder([]);
    }
  });

  try {
    await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
    await page.getByRole('navigation', { name: 'Navegación de administración' })
      .getByRole('link', { name: 'Albergues y responsables' }).click();
    const acceso = page.getByRole('link', { name: 'Revisar solicitudes de alta', exact: true });
    await expect(acceso).toBeVisible();
    const insignia = acceso.locator('.admin-shelters__review-count');
    await expect(insignia).toHaveCount(0);
    pendiente = recibida = true;
    emitir();
    await expect(acceso).toHaveAccessibleDescription('1 solicitud pendiente');
    await expect(insignia).toHaveText('1');
    await page.getByRole('button', { name: 'Avisos, 1 sin leer' }).press('Enter');
    await expect(page.getByText('Avisos de administración', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Nueva solicitud de alta de albergue/ }).press('Enter');
    await expect(page).toHaveURL('/administracion/albergues/solicitudes-alta?solicitud=17');
    await expect(page.getByRole('button', { name: 'Aprobar solicitud' })).toBeVisible();
    expect(seleccion).toBe('17');
    await expect(page.getByRole('button', { name: 'Avisos', exact: true })).toBeVisible();
    expect(leida).toBe(true);
    await page.getByRole('link', { name: 'Volver a Albergues y responsables' }).click();
    await expect(insignia).toHaveText('1');
    await acceso.click();
    await page.locator('.revision-alta__solicitud summary').press('Enter');
    await page.getByRole('button', { name: 'Aprobar solicitud' }).click();
    await expect(page.getByText('Aprobada', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Volver a Albergues y responsables' }).click();
    await expect(insignia).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    emitir();
  }
});

async function iniciarSesion(page, rol, atender) {
  const user = { id: '1', correo: 'cuenta@example.test', rol };
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    const responder = (json, status = 200) => route.fulfill({ json, status });
    if (url.pathname === '/api/auth/refresh') return responder({}, 401);
    if (url.pathname === '/api/auth/login') return responder({ token: 'test-' + rol, expiresIn: 3600, user });
    if (url.pathname === '/api/auth/me') return responder(user);
    return atender(url, responder, route) ?? responder({
      total_adopciones: 0, total_albergues: 0, albergues: [], adopciones_recientes: [], total: 0, recientes: [],
    });
  });
  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill(user.correo);
  await page.getByLabel('Contraseña', { exact: true }).fill('cuenta-de-prueba');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).not.toHaveURL('/acceso');
}

test('Admin valida y sube una foto al crear un albergue', async ({ page }) => {
  const foto = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2QAAAAASUVORK5CYII=', 'base64');
  const altas = [];
  let registros = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await iniciarSesion(page, 'ADMIN', (url, responder, route) => {
    if (url.pathname === '/api/albergues/cuentas-disponibles/') {
      return responder([{ id: 30, correo: 'libre@example.test', asignada: false }]);
    }
    if (url.pathname !== '/api/albergues/') return;
    const request = route.request();
    if (request.method() === 'POST') {
      return new Response(request.postDataBuffer(), {
        headers: { 'Content-Type': request.headers()['content-type'] },
      }).formData().then(formulario => {
        altas.push(formulario);
        registros = [{ ...refugio, nombre: formulario.get('nombre'), activo: false, propietario_spring_id: 30 }];
        return responder(registros[0], 201);
      });
    }
    return responder({ count: registros.length, next: null, results: registros });
  });
  await page.getByRole('link', { name: 'Albergues y responsables', exact: true }).click();
  await page.getByRole('button', { name: 'Registrar albergue' }).click();
  await expect(page.getByLabel('URL de la foto del albergue')).toHaveCount(0);
  await page.getByLabel('Cuenta propietaria ALBERGUE').selectOption('30');
  await page.getByLabel('Nombre del albergue', { exact: true }).fill('Refugio de prueba');
  await page.getByLabel('Ubicación / dirección').fill('Lima');
  await page.getByLabel('Albergue activo y visible en el catálogo').uncheck();
  const selector = page.getByLabel('Subir foto del albergue');
  await selector.setInputFiles({ name: 'archivo.txt', mimeType: 'text/plain', buffer: Buffer.from('texto') });
  await expect(page.getByText('Selecciona una foto JPEG o PNG.')).toBeVisible();
  await page.getByRole('button', { name: 'Crear albergue' }).click();
  await expect(selector).toBeFocused();
  expect(altas).toHaveLength(0);

  await selector.setInputFiles({ name: 'fachada.png', mimeType: 'image/png', buffer: foto });
  const vistaPrevia = page.getByRole('img', { name: 'Vista previa: subir foto del albergue' });
  await expect(vistaPrevia).toBeVisible();
  await expect.poll(() => vistaPrevia.evaluate(imagen => imagen.naturalWidth)).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Crear albergue' }).click();
  await expect(page.getByText('Albergue registrado y vinculado a su propietario.')).toBeVisible();
  await expect(page.getByRole('article', { name: 'Refugio de prueba' })).toContainText('Inactivo');
  expect(altas).toHaveLength(1);
  expect(altas[0].get('propietario_spring_id')).toBe('30');
  expect(altas[0].get('activo')).toBe('false');
  expect(altas[0].get('foto_perfil').name).toBe('fachada.png');
  expect(altas[0].has('foto_url')).toBe(false);
});

test('Admin puede consultar albergues mientras se recupera el selector de cuentas', async ({ page }) => {
  let cuentasDisponibles = false;
  await page.setViewportSize({ width: 1440, height: 900 });
  await iniciarSesion(page, 'ADMIN', (url, responder) => {
    if (url.pathname === '/api/albergues/cuentas-disponibles/') {
      return cuentasDisponibles
        ? responder([{ id: 30, correo: 'libre@example.test', asignada: false }])
        : responder({ detail: 'Servicio no disponible.' }, 503);
    }
    if (url.pathname === '/api/albergues/') return responder({ count: 1, next: null, results: [refugio] });
  });
  await page.getByRole('link', { name: 'Albergues y responsables', exact: true }).click();
  await expect(page.getByRole('article', { name: refugio.nombre })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('No se pudieron cargar las cuentas propietarias.');
  const registrar = page.getByRole('button', { name: 'Registrar albergue' });
  await expect(registrar).toBeDisabled();
  cuentasDisponibles = true;
  await page.getByRole('button', { name: 'Actualizar lista' }).click();
  await expect(registrar).toBeEnabled();
  await registrar.click();
  await expect(page.getByLabel('Cuenta propietaria ALBERGUE').getByRole('option', { name: 'libre@example.test' })).toBeAttached();
});

for (const ancho of [1440, 390]) {
  test('Albergues y responsables mantiene consulta y acciones a ' + ancho + 'px', async ({ page }) => {
    const consultas = [];
    let fallar = true;
    let registros = [refugio, segundo];
    await page.setViewportSize({ width: ancho, height: 900 });
    await iniciarSesion(page, 'ADMIN', (url, responder, route) => {
      if (url.pathname === '/api/albergues/cuentas-disponibles/') {
        return responder([{ id: 20, correo: correoLargo, asignada: true }, { id: 30, correo: 'libre@example.test', asignada: false }]);
      }
      if (url.pathname === '/api/albergues/solicitudes-alta/') return responder({ count: 0, next: null, results: [] });
      if (url.pathname === '/api/albergues/11/' && route.request().method() === 'DELETE') {
        return responder({ detail: 'Este albergue tiene mascotas.' }, 409);
      }
      if (url.pathname === '/api/albergues/') {
        const pagina = Number(url.searchParams.get('page'));
        const busqueda = url.searchParams.get('search') ?? '';
        consultas.push({ pagina, busqueda });
        if (fallar) return responder({ detail: 'Servicio no disponible.' }, 503);
        const coincidencias = registros.filter(s => (s.nombre + ' ' + s.responsable_nombre).toLowerCase().includes(busqueda.toLowerCase()));
        return responder({ count: coincidencias.length, next: coincidencias.length > pagina ? '?page=2' : null, results: coincidencias.slice(pagina - 1, pagina) });
      }
    });
    if (ancho === 390) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
    await page.getByRole('navigation', { name: 'Navegación de administración' })
      .getByRole('link', { name: 'Albergues y responsables' }).click();
    await expect(page).toHaveURL('/administracion/albergues');
    await expect(page.getByRole('alert')).toContainText('Servicio no disponible.');
    fallar = false;
    await page.getByRole('button', { name: 'Reintentar' }).press('Enter');

    const lista = page.getByRole('region', { name: 'Albergues registrados', exact: true });
    await expect(lista.getByText('2 registros', { exact: true })).toBeVisible();
    const contadores = page.locator('.admin-shelters__metrics');
    await expect(contadores.locator('dd')).toHaveText(['2', '1']);
    const fila = lista.getByRole('article', { name: refugio.nombre });
    await expect(fila).toContainText('Activo');
    await expect(fila).toContainText('10 mascotas');
    await expect(fila).toContainText('Ana Paredes');
    const correo = fila.getByText(correoLargo, { exact: true });
    await expect(correo).toBeVisible();
    expect(await correo.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await fila.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(ancho === 390 ? 1 : 3);

    const ver = fila.getByRole('button', { name: 'Ver', exact: true });
    await ver.press('Enter');
    await expect(page.getByRole('dialog', { name: refugio.nombre })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar detalle' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(ver).toBeFocused();
    const editar = fila.getByRole('button', { name: 'Editar' });
    await editar.press('Enter');
    await expect(page.getByRole('heading', { name: 'Editar albergue' })).toBeFocused();
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(editar).toBeFocused();

    await fila.getByRole('button', { name: 'Eliminar' }).press('Enter');
    await page.getByRole('button', { name: 'Conservar albergue' }).press('Enter');
    await expect(fila).toBeVisible();
    await fila.getByRole('button', { name: 'Eliminar' }).press('Enter');
    await page.getByRole('button', { name: 'Confirmar eliminación' }).press('Enter');
    await expect(page.getByRole('alert')).toContainText('Este albergue tiene mascotas.');
    await expect(fila).toBeVisible();

    await page.getByRole('button', { name: 'Registrar albergue', exact: true }).press('Enter');
    await expect(page.getByRole('heading', { name: 'Registrar albergue' })).toBeFocused();
    await expect(page.getByLabel('Cuenta propietaria ALBERGUE').locator('option')).toHaveText([
      'Selecciona una cuenta existente', 'libre@example.test',
    ]);
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await lista.getByRole('button', { name: 'Siguiente' }).click();
    await expect(lista.getByText('Página 2')).toBeVisible();
    const otraFila = lista.getByRole('article', { name: segundo.nombre });
    await expect(otraFila).toContainText('Inactivo');
    await expect(otraFila).toContainText('Información pendiente');
    await expect(otraFila).toContainText('Sin indicar');
    await page.getByRole('button', { name: 'Actualizar lista' }).click();
    await expect(otraFila).toBeVisible();
    expect(consultas.at(-1)).toEqual({ pagina: 2, busqueda: '' });

    const buscar = page.getByRole('searchbox', { name: 'Nombre del albergue o responsable' });
    await buscar.fill('Ana Paredes');
    await buscar.press('Enter');
    await expect(lista.getByText('1 registro', { exact: true })).toBeVisible();
    await expect(lista.getByText('Página 1')).toBeVisible();
    await expect(contadores.locator('dd')).toHaveText(['2', '1']);
    expect(consultas).toContainEqual({ pagina: 1, busqueda: 'Ana Paredes' });
    await buscar.fill('sin coincidencia');
    await buscar.press('Enter');
    await expect(lista.getByText('No encontramos albergues con esa búsqueda')).toBeVisible();
    registros = [];
    await buscar.clear();
    await buscar.press('Enter');
    await expect(lista.getByText('Aún no hay albergues registrados')).toBeVisible();

    await page.getByRole('link', { name: 'Revisar solicitudes de alta' }).press('Enter');
    await expect(page).toHaveURL('/administracion/albergues/solicitudes-alta');
    await expect(page.getByRole('heading', { name: 'Solicitudes de alta de albergues' })).toBeVisible();
  });
}

for (const rol of ['ADOPTANTE', 'ALBERGUE']) {
  test(rol + ' no accede a la pantalla administrativa de albergues', async ({ page }) => {
    const consultasAdmin = [];
    await iniciarSesion(page, rol, url => {
      if (url.pathname === '/api/albergues/cuentas-disponibles/') consultasAdmin.push(url.pathname);
    });
    await page.evaluate(() => history.pushState({}, '', '/administracion/albergues'));
    await page.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate')));
    await expect(page).toHaveURL(rol === 'ALBERGUE' ? '/albergue' : /\/adoptante(?:\/|$)/);
    await expect(page.getByRole('heading', { name: 'Albergues y responsables' })).toHaveCount(0);
    expect(consultasAdmin).toEqual([]);
  });
}

for (const ancho of [1440, 390]) {
  test(`revisión de alta con datos agrupados y decisión a ${ancho}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    if (ancho === 390) await page.emulateMedia({ reducedMotion: 'reduce' });
    const registro = {
      id: 17, correo: correoLargo, estado: 'PENDIENTE', tiene_foto: true,
      actualizado_en: '2026-11-29T10:00:00Z',
      datos: { nombre: 'Refugio Huellas y Segunda Oportunidad para Animales Rescatados',
        descripcion: refugio.descripcion, direccion: refugio.direccion,
        capacidad_maxima: 0, responsable_nombre: refugio.responsable_nombre, responsable_email: correoLargo },
    };
    let decision;
    let intentos = 0;
    await iniciarSesion(page, 'ADMIN', (url, responder, route) => {
      if (url.pathname === '/api/albergues/') return responder({ count: 0, next: null, results: [] });
      if (url.pathname === '/api/albergues/cuentas-disponibles/') return responder([]);
      if (url.pathname === '/api/albergues/solicitudes-alta/')
        return responder({ count: 1, next: null, results: [registro] });
      if (url.pathname === '/api/albergues/solicitudes-alta/17/' && route.request().method() === 'PATCH') {
        decision = route.request().postDataJSON();
        if (++intentos === 1) return responder({ detail: 'No se pudo guardar la decisión.' }, 503);
        return responder({ ...registro, estado: 'APROBADA', albergue_id: 11, tiene_foto: false });
      }
    });
    if (ancho === 390) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
    await page.getByRole('navigation', { name: 'Navegación de administración' })
      .getByRole('link', { name: 'Albergues y responsables' }).click();
    await page.getByRole('link', { name: 'Revisar solicitudes de alta' }).click();
    const fila = page.locator('.revision-alta__solicitud summary');
    await expect(fila).toContainText('Pendiente de revisión');
    await expect(fila.getByText('Ver solicitud')).toBeVisible();
    const titulo = page.getByRole('heading', { name: 'Solicitudes de alta de albergues' });
    expect(await titulo.evaluate(h => parseFloat(getComputedStyle(h).fontSize))).toBeGreaterThan(27);
    await expect(page.locator('.revision-alta')).toHaveCSS('animation-name', ancho === 390 ? 'none' : 'revision-alta-entrada');
    await page.screenshot({ path: testInfo.outputPath('revision-alta-cerrada.png'), fullPage: true, animations: 'disabled' });
    await fila.press('Enter');
    await expect(fila).toBeFocused();
    await expect(fila.getByText('Ocultar detalles')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Información institucional' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Responsable del albergue' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descargar foto del albergue' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rechazar solicitud' })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('revision-alta.png'), fullPage: true });
    await page.getByRole('button', { name: 'Aprobar solicitud' }).press('Enter');
    await expect(page.getByRole('alert')).toContainText('No se pudo guardar la decisión.');
    await page.getByRole('button', { name: 'Aprobar solicitud' }).press('Enter');
    await expect(fila).toBeFocused();
    await expect(fila).toContainText('Aprobada');
    await expect(page.getByText('Albergue vinculado #11')).toBeVisible();
    expect(decision).toEqual({ estado: 'APROBADA', motivo: '', actualizado_en: registro.actualizado_en });
  });
}
