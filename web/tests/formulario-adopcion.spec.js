import { expect, test } from '@playwright/test';

const pet = {
  id: 12,
  nombre: 'Luna',
  albergue: 'Refugio Esperanza',
  albergueId: 7,
  especie: 'Perro',
  tamano: 'Mediano',
  edadMeses: 18,
  estado: 'Disponible',
  temperamento: 'Sociable',
  energia: 'Media',
  descripcion: 'Disfruta los paseos.',
};
const detalle = '/adoptante/catalogo/12';
const fecha = '2026-11-15T15:00:00Z';

async function entrar(page, role, path) {
  const correo = `${role.toLowerCase()}@example.test`;
  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill(correo);
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(role === 'ALBERGUE' ? /\/albergue/ : /\/adoptante\//);
  await page.evaluate(destino => {
    window.history.pushState({}, '', destino);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await expect(page).toHaveURL(path);
}

test('el formulario muestra los requisitos pendientes con el encabezado de adopción', async ({ page }) => {
  const correo = 'adoptante@example.test';
  const photo = '/images/mascotas-portada.webp';
  let favoritos = [];
  await page.route('**/api/**', route => {
    const { pathname } = new URL(route.request().url());
    const send = (json, status = 200) => route.fulfill({ json, status });
    if (pathname === '/api/auth/refresh') return send({}, 401);
    if (pathname === '/api/auth/login') return send({ token: 'prueba', expiresIn: 3600,
      user: { id: '1', correo, rol: 'ADOPTANTE' } });
    if (pathname === '/api/auth/me') return send({ id: '1', correo, rol: 'ADOPTANTE' });
    if (pathname === '/api/catalogo/12') return send({ ...pet, fotografiaUrl: photo });
    if (pathname === '/api/perfil') return send({ finalizado: false });
    if (pathname === '/api/perfil/favoritos') return send(favoritos);
    if (pathname === '/api/perfil/favoritos/12' && route.request().method() === 'PUT') {
      favoritos = [pet];
      return route.fulfill({ status: 204 });
    }
    return send([]);
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await entrar(page, 'ADOPTANTE', detalle + '/solicitud');
  const formulario = page.getByRole('region', { name: 'Formulario de adopción' });
  await expect(formulario.locator('header img')).toHaveAttribute('src', '/images/historia-adopcion-mascotas.png');
  await expect(formulario.getByRole('link', { name: 'Volver al detalle' })).toHaveAttribute('href', detalle);
  await expect(formulario.getByRole('img', { name: pet.nombre })).toBeVisible();
  await expect(formulario.getByText('Pendiente de completar', { exact: true })).toBeVisible();
  await expect(formulario.getByText(pet.descripcion, { exact: true })).toBeVisible();
  await expect(formulario.getByRole('link', { name: 'Completar perfil' })).toHaveAttribute('href', '/adoptante/mi-perfil/cuestionario');
  await expect(formulario.getByRole('link', { name: 'Gestionar autorización' })).toHaveAttribute('href', '/adoptante/mi-perfil/autorizaciones');
  await expect(formulario.locator('form')).toHaveCount(0);

  const favorito = formulario.getByRole('button', { name: 'Guardar Luna en favoritos' });
  await expect(favorito).toBeEnabled();
  await favorito.press('Enter');
  await expect(formulario.getByRole('button', { name: 'Quitar Luna de favoritos' })).toHaveAttribute('aria-pressed', 'true');

  const estado = formulario.locator('.adoption-application__status');
  const foto = formulario.locator('.adoption-application__photo');
  expect((await estado.boundingBox()).x).toBeGreaterThan((await foto.boundingBox()).x);
  await page.setViewportSize({ width: 390, height: 850 });
  expect((await estado.boundingBox()).y).toBeGreaterThan((await foto.boundingBox()).y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('envía las respuestas desde el detalle y refleja la decisión del albergue sin recargar', async ({
  browser,
  baseURL,
}) => {
  const adoptante = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  const albergue = await browser.newPage({ baseURL });
  let solicitud;
  let consultasDetalle = 0;
  const eventos = [];

  async function mock(page, rol) {
    await page.route('**/api/**', async route => {
      const request = route.request();
      const { pathname, searchParams } = new URL(request.url());
      const send = (json, status = 200) => route.fulfill({ json, status });
      const addEvent = (estado, title, descripcion) =>
        eventos.push({
          id: eventos.length + 1,
          tipo: estado,
          tipo_display: title,
          estado_nuevo: estado,
          descripcion,
          ocurrido_en: fecha,
        });
      switch (pathname) {
        case '/api/auth/refresh':
          return send({ error: 'Sin sesión' }, 401);
        case '/api/auth/login':
          return send({ token: rol, expiresIn: 3600, user: { id: '1', correo: `${rol.toLowerCase()}@example.test`, rol } });
        case '/api/auth/me':
          return send({ id: '1', correo: `${rol.toLowerCase()}@example.test`, rol });
        case '/api/catalogo':
          return send({ items: [pet], total: 1 });
        case '/api/catalogo/12':
          return send(pet);
        case '/api/perfil':
          return send({ finalizado: true });
        case '/api/autorizaciones':
          return send([{ albergueId: pet.albergueId, estado: 'ACTIVA' }]);
        case '/api/solicitudes': {
          const { mascotaId, respuestasCuestionario } = request.postDataJSON();
          expect(mascotaId).toBe(pet.id);
          expect(respuestasCuestionario).toMatchObject({
            nombreCompleto: 'Camila de prueba',
            dni: '12345678',
            permisoPropietarioDetalle: 'Autorización escrita',
            tieneAlergias: false,
            planCuidado: 'Paseos diarios y controles veterinarios.',
          });
          expect(respuestasCuestionario).not.toHaveProperty('alergiasDetalle');
          solicitud = {
            id: 42,
            mascota: pet.id,
            mascota_nombre: pet.nombre,
            postulante_nombre: 'Camila',
            fecha_solicitud: fecha,
            estado: 'PENDIENTE',
            respuestas_cuestionario: respuestasCuestionario,
          };
          addEvent('SOLICITUD_CREADA', 'Solicitud creada', 'Solicitud enviada.');
          return send(solicitud, 201);
        }
        case '/api/acceso/solicitudes/':
          expect(searchParams.get('vista')).toBe('resumen');
          return send({ results: [{ ...solicitud, respuestas_cuestionario: undefined }] });
        case '/api/acceso/solicitudes/42/':
          consultasDetalle += 1;
          return send(solicitud);
        case '/api/acceso/solicitudes/42/cambiar-estado/': {
          const decision = request.postDataJSON();
          solicitud = { ...solicitud, ...decision };
          addEvent(
            decision.estado,
            decision.estado === 'APROBADA' ? 'Solicitud aprobada' : 'Solicitud observada',
            decision.observaciones_revision
          );
          return send(solicitud);
        }
        case '/api/solicitudes/42/seguimiento':
          return send({ solicitudId: 42, estadoActual: solicitud.estado, eventos });
        default:
          return send([], 404);
      }
    });
  }

  try {
    await mock(adoptante, 'ADOPTANTE');
    await mock(albergue, 'ALBERGUE');
    await entrar(adoptante, 'ADOPTANTE', detalle);
    await expect(
      adoptante.getByRole('heading', { name: 'Solicitar adopción', exact: true })
    ).toHaveCount(0);
    await expect(adoptante.getByRole('heading', { name: pet.nombre, level: 1 })).toBeVisible();
    const refugio = adoptante.getByRole('region', { name: pet.albergue, exact: true });
    await refugio.getByText('Elegir una acción', { exact: true }).click();
    await adoptante.getByRole('link', { name: 'Llenar formulario de adopción' }).click();
    await expect(adoptante).toHaveURL(/\/catalogo\/12\/solicitud$/);
    const formulario = adoptante.locator('.adoption-form');
    await formulario.getByRole('button', { name: /Continuar/ }).click();
    await expect(formulario.getByText('Completa este campo.').first()).toBeVisible();
    await formulario.getByLabel('Nombre completo').fill('Camila de prueba');
    const dni = formulario.getByLabel('DNI declarado (8 dígitos)');
    await dni.fill('1234');
    expect(await dni.evaluate(input => input.validity.patternMismatch)).toBe(true);
    await dni.fill('12345678');
    await formulario.getByLabel('Dirección del hogar').fill('Dirección de prueba');
    await formulario.getByLabel('Teléfono de contacto').fill('999888777');
    await formulario.getByRole('button', { name: /Continuar/ }).click();
    await formulario.getByLabel('Propiedad de vivienda').selectOption('Alquilada');
    await formulario.getByLabel(/permiso del propietario/).fill('Autorización escrita');
    await formulario.getByLabel(/espacios tendrá/).fill('Sala y patio');
    await formulario.getByRole('button', { name: /Anterior/ }).click();
    await expect(formulario.getByLabel('Nombre completo')).toHaveValue('Camila de prueba');
    await formulario.getByRole('button', { name: /Continuar/ }).click();
    await expect(formulario.getByLabel(/espacios tendrá/)).toHaveValue('Sala y patio');
    await formulario.getByRole('button', { name: /Continuar/ }).click();
    await formulario.getByRole('group', { name: /alergia a los animales/ }).getByLabel('Sí').check();
    await formulario.getByLabel('Detalle de alergias').fill('Respuesta que se ocultará');
    await formulario.getByRole('group', { name: /alergia a los animales/ }).getByLabel('No').check();
    await formulario.getByRole('group', { name: /requieren cuidados especiales/ }).getByLabel('No').check();
    await formulario.getByRole('button', { name: /Continuar/ }).click();
    await formulario.getByLabel(/Por qué quieres adoptar/).fill('Quiero darle un hogar a Luna.');
    await formulario
      .getByLabel(/organizarás sus cuidados/)
      .fill('Paseos diarios y controles veterinarios.');
    await formulario.getByLabel(/Has cuidado mascotas/).selectOption('false');
    await formulario.getByRole('button', { name: /Continuar/ }).click();
    await formulario.getByLabel(/Aceptas la esterilización/).selectOption('true');
    await formulario.getByLabel(/Aceptas el seguimiento/).selectOption('true');
    await formulario.getByLabel(/cubrir los gastos/).selectOption('true');
    await formulario.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(adoptante).toHaveURL(/\/solicitudes\/42$/);
    await expect(adoptante.locator('.tracking-badge')).toHaveText('Pendiente');

    await entrar(albergue, 'ALBERGUE', '/albergue/solicitudes');
    const abrir = albergue.getByRole('button', { name: 'Ver solicitud de adopción' });
    await expect(abrir).toBeVisible();
    expect(consultasDetalle).toBe(0);
    await abrir.click();
    const dialogo = albergue.getByRole('dialog', { name: 'Solicitud de adopción' });
    await expect(dialogo.getByText('Autorización escrita')).toBeVisible();
    await dialogo.getByRole('button', { name: 'Rechazar', exact: true }).click();
    await expect(dialogo.getByRole('alert')).toContainText('Escribe el motivo');
    await dialogo.getByLabel('Motivo de la decisión').fill('Coordinar una visita.');
    await dialogo.getByRole('button', { name: 'Observar', exact: true }).click();
    await expect(dialogo.getByText('OBSERVADA', { exact: true })).toBeVisible();
    await expect(adoptante.locator('.tracking-badge')).toHaveText('Observada', { timeout: 12_000 });
    await expect(adoptante.getByText('Coordinar una visita.')).toBeVisible();
    await dialogo.getByLabel('Motivo de la decisión').fill('La visita fue satisfactoria.');
    await dialogo.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await expect(adoptante.locator('.tracking-badge')).toHaveText('Aprobada', { timeout: 12_000 });
    await expect(adoptante.getByText('La visita fue satisfactoria.')).toBeVisible();
    await albergue.keyboard.press('Escape');
    await expect(dialogo).toHaveCount(0);
    await expect(abrir).toBeFocused();
  } finally {
    await Promise.all([adoptante.close(), albergue.close()]);
  }
});

test('ordena las solicitudes en cuatro columnas y abre las observaciones veterinarias a demanda', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const usuario = { id: '1', correo: 'albergue@example.test', rol: 'ALBERGUE' };
  const solicitudes = ['Luna', 'Polo', 'Nube', 'Milo', 'Copito'].map((nombre, index) => ({
    id: 42 + index,
    mascota: pet.id + index,
    mascota_nombre: nombre,
    postulante_nombre: `${nombre.toLowerCase()}.persona.con.correo.extenso@example.test`,
    fecha_solicitud: fecha,
    estado: 'APROBADA',
    estado_display: 'Aprobada',
  }));
  let actual = {
    ...solicitudes[0],
    estado_revision_veterinaria: 'PENDIENTE',
    ficha_veterinaria: { esterilizado: false, vacunas_al_dia: true, estado_salud_general: 'En buen estado.' },
  };
  const revisiones = [];
  let fallaObservacion = true;
  await page.route('**/api/**', route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const send = (json, status = 200) => route.fulfill({ json, status });
    switch (pathname) {
      case '/api/auth/refresh': return send({}, 401);
      case '/api/auth/login': return send({ token: 'prueba', expiresIn: 3600, user: usuario });
      case '/api/auth/me': return send(usuario);
      case '/api/acceso/solicitudes/': return send({ results: solicitudes });
      case '/api/acceso/solicitudes/42/': return send(actual);
      case '/api/acceso/solicitudes/42/revisar-veterinaria/': {
        const revision = request.postDataJSON();
        if (fallaObservacion) {
          fallaObservacion = false;
          return send({ detail: 'No se pudo guardar la revisión.' }, 503);
        }
        revisiones.push(revision);
        actual = { ...actual, ...revision };
        return send(actual);
      }
      default: return send({ results: [], count: 0 });
    }
  });

  await entrar(page, 'ALBERGUE', '/albergue/solicitudes');
  const tarjetas = page.locator('.solicitudes-albergue__cuadricula > article');
  await expect(tarjetas).toHaveCount(5);
  const boxes = await Promise.all((await tarjetas.all()).map(tarjeta => tarjeta.boundingBox()));
  expect(boxes.slice(0, 4).map(box => box.y)).toEqual(Array(4).fill(boxes[0].y));
  expect(boxes[4].y).toBeGreaterThan(boxes[0].y);
  await page.screenshot({ path: testInfo.outputPath('solicitudes-cuadricula.png'), fullPage: true });
  await page.setViewportSize({ width: 834, height: 1112 });
  const tableta = await Promise.all((await tarjetas.all()).map(tarjeta => tarjeta.boundingBox()));
  expect(tableta[0].y).toBe(tableta[1].y);
  expect(tableta[2].y).toBeGreaterThan(tableta[0].y);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(834);
  await page.setViewportSize({ width: 1440, height: 1000 });

  const abrir = page.getByRole('article', { name: 'Luna' }).getByRole('button', { name: 'Ver solicitud de adopción' });
  await abrir.press('Enter');
  const dialogo = page.getByRole('dialog', { name: 'Solicitud de adopción' });
  const nota = dialogo.getByRole('textbox', { name: 'Observaciones veterinarias' });
  const observar = dialogo.getByRole('button', { name: 'Observar ficha' });
  const rechazar = dialogo.getByRole('button', { name: 'Rechazar aptitud' });
  await expect(observar).toBeEnabled();
  await expect(nota).toHaveCount(0);
  await observar.press('Enter');
  await expect(nota).toBeFocused();
  const guardar = dialogo.getByRole('button', { name: 'Guardar observación' });
  await guardar.press('Enter');
  await expect(nota).toHaveAccessibleDescription('Escribe el motivo de la observación o el rechazo.');
  expect(revisiones).toHaveLength(0);
  await nota.fill('Completar la revisión clínica.');
  await guardar.press('Enter');
  await expect(dialogo.getByRole('alert')).toHaveText('No se pudo guardar la revisión.');
  await expect(nota).toHaveValue('Completar la revisión clínica.');
  await guardar.press('Enter');
  await expect(nota).toHaveCount(0);
  await expect(observar).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
  await expect.poll(() => dialogo.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await rechazar.press('Enter');
  await expect(nota).toBeFocused();
  await expect(nota).toHaveValue('');
  await dialogo.getByRole('button', { name: 'Cancelar', exact: true }).press('Enter');
  await expect(nota).toHaveCount(0);
  await expect(rechazar).toBeFocused();
  await rechazar.press('Enter');
  await nota.fill('La ficha requiere una actualización antes del recojo.');
  const confirmar = dialogo.getByRole('button', { name: 'Confirmar rechazo de aptitud' });
  await nota.evaluate(area => area.closest('form').scrollIntoView({ block: 'end' }));
  await page.screenshot({ path: testInfo.outputPath('solicitudes-revision-movil.png') });
  await confirmar.press('Enter');
  await expect(nota).toHaveCount(0);

  await dialogo.getByRole('button', { name: 'Mascota apta' }).press('Enter');
  await expect(dialogo.getByRole('heading', { name: 'Recojo', exact: true })).toBeVisible();
  await expect(nota).toHaveCount(0);
  expect(revisiones).toEqual([
    { estado_revision_veterinaria: 'OBSERVADA', observaciones_revision_veterinaria: 'Completar la revisión clínica.' },
    { estado_revision_veterinaria: 'RECHAZADA', observaciones_revision_veterinaria: 'La ficha requiere una actualización antes del recojo.' },
    { estado_revision_veterinaria: 'APTA', observaciones_revision_veterinaria: '' },
  ]);
  await page.keyboard.press('Escape');
  await expect(abrir).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
