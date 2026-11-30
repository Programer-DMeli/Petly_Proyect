import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const sizes = [{ name: 'escritorio', width: 1440, height: 1000, columns: 4 }, { name: 'tableta', width: 834, height: 1112, columns: 2 }, { name: 'movil', width: 390, height: 844, columns: 1 }];
const roleHome = { ADOPTANTE: '/adoptante/catalogo', ALBERGUE: '/albergue', ADMIN: '/administracion' };
const initialShelter = { id: 1, nombre: 'Refugio Esperanza', direccion: 'Lima, Perú', descripcion: 'Una nueva oportunidad para cada compañero.', telefono: '999111222', email: 'refugio@example.test', sitio_web: '', horario_atencion: '09:00–17:00', capacidad_maxima: 30, responsable_nombre: 'Responsable de prueba', responsable_email: 'responsable@example.test', responsable_telefono: '999111222', propietario_spring_id: 8, propietario_correo: 'albergue@example.test', activo: true, infraestructura: [] };
const profile = { vivienda: 'Casa', horasFuera: 4, presupuesto: 250, tieneNinos: false, tieneOtrasMascotas: false, finalizado: true };
const pets = Array.from({ length: 16 }, (_, index) => ({ id: index + 1, nombre: ['Luna', 'Toby', 'Nube', 'Miel', 'Simba', 'Bruno', 'Domi', 'Copito'][index % 8] + (index > 7 ? ' II' : ''), especie: index % 2 ? 'Gato' : 'Perro', tamano: 'Mediano', edadMeses: 24, temperamento: 'Sociable', energia: 'Media', descripcion: 'Compañero de prueba para revisar la interfaz.', albergue: 'Refugio Esperanza', albergueId: 1, ubicacion: 'Lima', estado: 'Disponible', fotografiaUrl: '/images/mascotas-portada.webp', compatibilidad: { porcentaje: 85, puntaje: 85, cobertura: 100, datosInsuficientes: false, mensaje: 'Compatibilidad orientativa.', versionReglas: 'v1', criterios: [] } }));

async function mockApis(page, role, dashboard = false, sidebarCounts = false) {
  let favorites = [], shelter = { ...initialShelter }, currentProfile = { ...profile };
  let solicitudes = [{ id: 1, mascota: 1, mascota_nombre: 'Luna', postulante_nombre: 'Adoptante de prueba', estado: 'PENDIENTE', fecha_solicitud: '2026-10-27T10:00:00Z', mensaje_postulante: 'Quiero conocer a Luna.', observaciones_revision: '', respuestas_cuestionario: {} }];
  let events = [{ id: 1, titulo: 'Encuentro de adopción', descripcion: 'Conoce a los compañeros del albergue.', inicio: '2026-11-15T15:00:00Z', fin: '2026-11-15T18:00:00Z', ubicacion: 'Lima', contacto_publico: 'refugio@example.test', cancelado: false, albergue_nombre: 'Refugio Esperanza' }];
  const today = '2026-11-27';
  const stories = ['Bruno', 'Luna', 'Milo'].map((mascota_nombre, index) => ({
    id: index + 1, mascota_nombre, historia: ['De albergue a hogar', 'Una nueva familia', 'Una historia de segunda oportunidad'][index],
    publicado_en: today, destacado: true, fotos: [{ id: index + 1, descarga_url: `http://localhost:5173/images/carruseles/imagen_${4 + index}.png` }],
  }));
  const caseDates = [...Array(12).fill(today), ...Array(9).fill('2026-10-15')];
  const cases = caseDates.map((fecha_entrega, index) => ({
    id: index + 1, fecha_entrega, cronograma: index ? [] : [{
      id: 14, mascota_nombre: 'Bruno', programado_para: `${today}T15:30:00Z`,
      modalidad: 'REPORTE', estado_entrega: 'ENVIADA', reporte_bienestar: { id: 11 },
    }],
  }));
  if (dashboard) {
    shelter.nombre = 'Huellitas Verdes';
    solicitudes = [
      { id: 24, mascota_nombre: 'Nube', estado: 'PENDIENTE', fecha_solicitud: `${today}T16:00:00Z` },
      { id: 23, mascota_nombre: 'Milo', estado: 'APROBADA', fecha_solicitud: `${today}T15:00:00Z` },
      { id: 22, mascota_nombre: 'Luna', estado: 'OBSERVADA', fecha_solicitud: `${today}T14:00:00Z` },
      ...Array.from({ length: 7 }, (_, i) => ({ id: 21 - i, mascota_nombre: 'Nube', estado: 'PENDIENTE', fecha_solicitud: '2026-11-22T15:00:00Z' })),
      ...Array.from({ length: 5 }, (_, i) => ({ id: 14 - i, mascota_nombre: 'Milo', estado: 'APROBADA', fecha_solicitud: '2026-11-20T15:00:00Z' })),
      { id: 8, mascota_nombre: 'Milo', estado: 'APROBADA', fecha_recojo_programado: today, fecha_solicitud: '2026-11-20T14:00:00Z' },
    ];
    events = [{ ...events[0], titulo: 'Jornada de adopción', inicio: `${today}T21:00:00Z` }];
  }
  let horarios = [], areas = [], consents = [{ albergueId: 1, estado: 'ACTIVA' }];
  const guideConfirmations = new Set();
  let notificationPreferences = { email: true, whatsapp: false, push: false, configuradas: false };
  const unknown = [], writes = [];
  let signedIn = false;
  const rules = [], needs = [], donations = [];
  const expediente = { id: 44, mascota_nombre: 'Copito', adoptante_nombre: 'Familia de prueba',
    fecha_entrega: '2026-11-01', evaluacion: null, cronograma: [] };
  const paged = values => ({ results: values, count: values.length, next: null, previous: null });
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname, method = request.method();
    const body = () => request.postDataJSON() ?? {};
    const send = (json, status = 200) => route.fulfill({ status, json });
    if (!['GET', 'OPTIONS'].includes(method)) writes.push({ path, method });
    if (path === '/api/auth/refresh') return sidebarCounts && signedIn
      ? send({ token: 'token-ui-test', expiresIn: 3600, user: { id: '7', correo: `${role.toLowerCase()}@example.test`, rol: role } })
      : send({ error: 'Sin sesión' }, 401);
    if (path === '/api/auth/login') {
      signedIn = true;
      return send({ token: 'token-ui-test', expiresIn: 3600,
        user: { id: '7', correo: `${role.toLowerCase()}@example.test`, rol: role } });
    }
    if (path === '/api/admin/usuarios') return send([]);
    if (path === '/api/admin/usuarios/resumen') return send({
      total: 20, recientes: [{ id: 9, nombre: 'Cuenta de prueba', creadoEn: today + 'T12:00:00' }],
    });
    if (path === '/api/acceso/administracion/inicio/') return send({
      total_adopciones: 2, total_albergues: 1,
      albergues: [{ albergue_id: shelter.id, albergue__nombre: shelter.nombre, total: 2 }],
      adopciones_recientes: [{ id: 1, mascota: 'Copito', fecha: today, foto: null }],
    });
    if (path === '/api/admin/auditoria') return send({ content: [], number: 0, size: 20, totalElements: 0, totalPages: 0, first: true, last: true, empty: true });
    if (path === '/api/admin/compatibilidad/reglas') return send({ pesos: { vivienda: 40, rutina: 30, convivencia: 30 }, versionReglas: 'v1' });
    if (path === '/api/admin/configuracion-global') return send({ maxImagenMb: 5, expiracionSesionDias: 30, actualizadoEn: null });
    if (path === '/api/acceso/analitica/adopciones/') return send({ total_adopciones: 0, por_mes: [], por_especie: [] });
    if (path === '/api/acceso/analitica/adopciones/ranking/') return send({ hasta: today, grupos: [], totales: { mascotas_ingresadas: 0, mascotas_entregadas: 0, tasa_adopcion: null, dias_promedio: null } });
    if (path === '/api/auth/me') return send({ id: '7', correo: `${role.toLowerCase()}@example.test`, rol: role });
    if (path === '/api/acceso/notificaciones/eventos/') return route.fulfill({ status: 204 });
    if (path === '/api/acceso/notificaciones/') return send({ ...paged([]), no_leidas: 0 });
    if (path === '/api/albergue/alertas-compatibilidad') return send({ results: [], no_leidas: 0 });
    if (path === '/api/mensajeria/conversaciones/no-leidos/') return send({ no_leidos: sidebarCounts ? 3 : 0 });
    if (path === '/api/mensajeria/conversaciones/') return send([]);
    if (path === '/api/mensajeria/conversaciones/1/') return send({
      conversacion: { id: 1, nombre_contacto: shelter.nombre, mascota: 'Luna', solicitud_id: 1,
        no_leidos: 0, promedio_respuesta_horas: null, puede_enviar: true },
      mensajes: [],
    });
    if (path === '/api/mensajeria/conversaciones/1/mensajes/') return send({ mensajes: [], leidos_hasta_id: null });
    if (path === '/api/mensajeria/bienvenida/') return send({ texto: '' });
    if (path === '/api/albergues/respuestas-chatbot/') {
      if (method === 'POST') {
        rules.push({ ...body(), id: rules.length + 1 });
        return send(rules.at(-1), 201);
      }
      return send(paged(rules));
    }
    if (path === '/api/albergues/respuestas-chatbot/metricas/') return send({
      desde: url.searchParams.get('desde'), hasta: url.searchParams.get('hasta'), total_consultas: 0, preguntas: [],
    });
    if (path === '/api/contratos/casos-exito/destacados/') return send(paged([]));
    if (path === '/api/mascotas/publicaciones/' || path === '/api/mascotas/galeria/') return send(paged([]));
    if (path === '/api/necesidades/' || path === '/api/donaciones/') {
      const rows = path === '/api/necesidades/' ? needs : donations;
      if (method === 'POST') {
        rows.push({ ...body(), id: rows.length + 1, estado: 'ABIERTA', albergue_nombre: shelter.nombre });
        return send(rows.at(-1), 201);
      }
      return send(paged(rows));
    }
    if (path === '/api/acceso/notificaciones/criterios/') return send({ activo: false, especie: '', tamanio: '', temperamento: '', edad_min_meses: null, edad_max_meses: null });
    if (path === '/api/notificaciones/preferencias') {
      if (method === 'PUT') notificationPreferences = { ...body(), configuradas: true };
      return send(notificationPreferences);
    }
    if (path === '/api/acceso/guia-adopcion/') {
      if (method === 'PUT') guideConfirmations.add(body().paso);
      return send({ confirmados: Array.from(guideConfirmations) });
    }
    if (path === '/api/configuracion/limite-imagen') return send({ maxImagenMb: 5 });
    if (path === '/api/asistente/cuestionario/guia') return send([]);
    if (path === '/api/asistente/preguntas-frecuentes') return send([]);
    if (path === '/api/perfil/favoritos') return send(favorites);
    if (/^\/api\/perfil\/favoritos\/\d+$/.test(path)) {
      const id = Number(path.split('/').pop());
      favorites = method === 'PUT' ? [...favorites.filter(p => p.id !== id), pets.find(p => p.id === id)] : favorites.filter(p => p.id !== id);
      return route.fulfill({ status: 204 });
    }
    if (path === '/api/catalogo/opciones') return send({ especies: ['Perro', 'Gato'], tamanos: ['Mediano'], temperamentos: ['Sociable'] });
    if (path === '/api/catalogo/albergues') return send([shelter]);
    if (path === '/api/catalogo') {
      const search = (url.searchParams.get('search') ?? '').toLowerCase();
      const rows = pets.filter(p => p.nombre.toLowerCase().includes(search) && (!url.searchParams.get('especie') || p.especie === url.searchParams.get('especie')));
      const n = Number(url.searchParams.get('page') ?? 1), size = Number(url.searchParams.get('pageSize') ?? 12);
      return send({ items: rows.slice((n - 1) * size, n * size), total: rows.length, page: n, pageSize: size });
    }
    if (/^\/api\/catalogo\/\d+$/.test(path)) return send(pets.find(p => p.id === Number(path.split('/').pop())));
    if (path === '/api/perfil/disponibilidad') { if (method === 'POST') horarios = body(); return send(horarios); }
    if (path === '/api/perfil') { if (method === 'PATCH') currentProfile = { ...currentProfile, ...body() }; return send(currentProfile); }
    if (path === '/api/autorizaciones') { if(method === 'POST') consents = [{albergueId:1,estado:'ACTIVA'}]; return send(method === 'POST' ? consents[0] : consents, method === 'POST' ? 201 : 200); }
    if (/^\/api\/autorizaciones\/\d+$/.test(path)) { consents=[]; return send({ detail: 'Autorización revocada.' }); }
    if (path === '/api/albergues/mi-perfil/') return send(shelter);
    if (/^\/api\/albergues\/\d+\/resenas$/.test(path)) {
      return send({ albergue_id: shelter.id, promedio: 0, total: 0, resenas: [] });
    }
    if (path === '/api/albergues/mi-solicitud-alta/') return send({ solicitud: null });
    if (path === '/api/albergues/cuentas-disponibles/') return send([{ id: 8, correo: 'albergue@example.test', asignada: true }, { id: 9, correo: 'otro@example.test', asignada: false }]);
    if (path === '/api/albergues/') return send(paged([shelter]));
    if (/^\/api\/albergues\/\d+\/$/.test(path)) { if (method === 'PATCH') shelter = { ...shelter, ...body() }; return send(shelter); }
    if (path.includes('/infraestructura/')) {
      if (method === 'POST') {
        const area = { ...body(), id: areas.length + 1 };
        areas.push(area);
        return send(area, 201);
      }
      if (method === 'PATCH') {
        const id = Number(path.split('/').at(-2));
        areas = areas.map(area => area.id === id ? { ...area, ...body() } : area);
        return send(areas.find(area => area.id === id));
      }
      return send(areas);
    }
    if (path === '/api/acceso/perfiles-compartidos/') return send([{ adoptanteId: 7, correo: 'adoptante@example.test' }]);
    if (/^\/api\/acceso\/perfiles-compartidos\/\d+\/$/.test(path)) return send({ ...profile, disponibilidad: horarios, solicitudesPrevias: [] });
    if (path === '/api/acceso/solicitudes/' || path === '/api/solicitudes') {
      if (method === 'POST') { const created = { ...solicitudes[0], id: 2, mascota: body().mascotaId, mensaje_postulante: body().mensajePostulante }; solicitudes.push(created); return send(created, 201); }
      if (dashboard) {
        const page = Number(url.searchParams.get('page') ?? '1');
        const offset = (page - 1) * 10;
        return send({
          ...paged(solicitudes.slice(offset, offset + 10)),
          count: solicitudes.length,
          next: offset + 10 < solicitudes.length ? `${url.pathname}?page=${page + 1}` : null,
        });
      }
      return send(paged(solicitudes));
    }
    if (path.includes('/cambiar-estado/')) { solicitudes[0] = { ...solicitudes[0], ...body() }; return send(solicitudes[0]); }
    if (path === '/api/acceso/solicitudes/1/') return send(solicitudes[0]);
    if (path.endsWith('/cancelar')) { solicitudes[0].estado = 'CANCELADA'; return send(solicitudes[0]); }
    if (path.endsWith('/seguimiento')) return send({ solicitudId: 1, estadoActual: solicitudes[0].estado, eventos: [] });
    if (path.includes('/fotos-hogar/')) return send([]);
    if (path === '/api/contratos/expedientes/' && dashboard) return send(paged(cases));
    if (path === '/api/contratos/expedientes/') return send(paged([expediente]));
    if (path === '/api/contratos/expedientes/44/') return send(expediente);
    if (path === '/api/contratos/seguimientos/' && method === 'POST') {
      expediente.cronograma.push({ ...body(), id: 42, estado: 'PROGRAMADO',
        estado_entrega: null, asesorias_veterinarias: [] });
      return send(expediente.cronograma.at(-1), 201);
    }
    if (path === '/api/contratos/casos-exito/publicados/' && dashboard) {
      expect(url.searchParams.get('albergue_id')).toBe(String(shelter.id));
      return send(paged(stories));
    }
    if (path === '/api/contratos/casos-exito/pendientes/' && sidebarCounts) {
      return send(paged(stories.slice(0, 2).map(story => ({ ...story, fotos: [] }))));
    }
    if (path === '/api/contratos/casos-exito/adopciones-disponibles/') return send([]);
    if (path.startsWith('/api/contratos/')) return send(paged([]));
    if (path.startsWith('/api/acceso/verificaciones-kyc/')) return send(paged([]));
    if (path === '/api/eventos/') { if (method === 'POST') { events.push({ ...body(), id: events.length + 1, albergue_nombre: shelter.nombre }); return send(events.at(-1), 201); } return send(paged(events)); }
    if (/^\/api\/eventos\/\d+\/$/.test(path)) { const id = Number(path.split('/').at(-2)); events = events.map(e => e.id === id ? { ...e, ...body() } : e); return send(events.find(e => e.id === id)); }
    if (path === '/api/mascotas/') return send(paged(pets.map(p => ({ id: p.id, nombre: p.nombre, codigo: `PET-${p.id}`, especie: 'PERRO', sexo: 'HEMBRA', tamanio: 'MEDIANO', temperamento: 'SOCIABLE', energia: 'MEDIA', edad_anos: 2, edad_meses: 0, estado: 'DISPONIBLE', foto_principal: p.fotografiaUrl, descripcion: p.descripcion }))));
    if (/^\/api\/mascotas\/\d+\/$/.test(path)) return send({ ...pets[0], especie: 'PERRO', tamanio: 'MEDIANO', foto_principal: '/images/mascotas-portada.webp', edad_anos: 2, edad_meses: 0 });
    unknown.push(`${method} ${path}`); return send({ error: `Ruta sin respuesta de prueba: ${path}` }, 500);
  });
  return { unknown, writes };
}
async function login(page, role) {
  await page.goto('/acceso'); await page.getByLabel('Correo electrónico', { exact: true }).fill(`${role.toLowerCase()}@example.test`); await page.getByLabel('Contraseña', { exact: true }).fill('password-ui-test'); await page.getByRole('button', { name: 'Entrar', exact: true }).click(); await expect(page).toHaveURL(roleHome[role]);
}
const adminNav = page => page.locator('#workspace-navigation[aria-label="Navegación de administración"]');
test('el inicio ADMIN separa la simulación de las cifras reales', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApis(page, 'ADMIN');
  await login(page, 'ADMIN');
  const home = page.getByRole('region', { name: 'Bienvenido al Panel de Control' });
  const tarjetas = home.locator('.admin-home__metric');
  const valores = tarjetas.locator('dd:first-of-type');
  await expect(tarjetas.locator('dt')).toHaveText(['Adopciones', 'Albergues', 'Usuarios']);
  await expect(home.locator('.admin-home__intro > svg')).toHaveCount(2);
  const boxes = await Promise.all((await tarjetas.all()).map(tarjeta => tarjeta.boundingBox()));
  expect(boxes[0].y).toBe(boxes[1].y);
  expect(boxes[1].y).toBe(boxes[2].y);
  const toggle = home.getByRole('button', { name: 'Simular adopciones' });
  await expect(valores).toHaveText(['2', '1', '20']);
  await toggle.press('Enter');
  await expect(page).toHaveURL('/administracion?simulacion=1');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(home.getByText('Datos ficticios en adopciones y ranking.')).toBeVisible();
  await expect(valores).toHaveText(['12', '1', '20']);
  await expect(home.getByRole('group', { name: 'Ranking de albergues' }).locator('li')).toHaveCount(7);
  await expect(home.getByRole('group', { name: 'Adopciones recientes' }).locator('li')).toHaveCount(12);
  const banner = home.getByRole('link', { name: 'Ver adopciones reales' });
  const bannerRegion = home.getByRole('region', { name: 'Construyamos juntos un mundo más pet friendly' });
  const marca = home.getByRole('img', { name: 'Petly. Un refugio más feliz' });
  await expect(bannerRegion.getByRole('heading')).toBeVisible();
  await expect(bannerRegion.getByText('Cada adopción hace la diferencia.')).toBeVisible();
  await expect(banner).toHaveAttribute('href', '/administracion/analitica/adopciones');
  for (const [imagen, archivo, ancho, alto] of [
    [bannerRegion.locator('img'), 'admin-inicio-adopciones.png', 2172, 724],
    [marca, 'admin-inicio-petly.png', 1339, 1174],
  ]) {
    await expect(imagen).toHaveAttribute('src', '/images/' + archivo);
    await expect.poll(() => imagen.evaluate(img => img.naturalWidth)).toBe(ancho);
    await expect.poll(() => imagen.evaluate(img => img.naturalHeight)).toBe(alto);
    const size = await imagen.boundingBox();
    expect(size.width / size.height).toBeCloseTo(ancho / alto);
  }
  await toggle.click();
  await expect(page).toHaveURL('/administracion');
  await expect(valores).toHaveText(['2', '1', '20']);
  await expect(home.getByRole('group', { name: 'Adopciones recientes' }).locator('li')).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  const mobileBoxes = await Promise.all((await tarjetas.all()).map(tarjeta => tarjeta.boundingBox()));
  expect(mobileBoxes[1].y).toBeGreaterThan(mobileBoxes[0].y);
  expect(mobileBoxes[2].y).toBeGreaterThan(mobileBoxes[1].y);
  const enlaceReal = home.getByRole('link', { name: 'Ver adopciones', exact: true });
  await enlaceReal.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/administracion/analitica/adopciones');
});

for (const width of [390, 1440]) test(`el inicio ADMIN carga más registros en ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await mockApis(page, 'ADMIN');
  const albergues = Array.from({ length: 6 }, (_, i) => ({
    albergue_id: i + 1, albergue__nombre: `Refugio ${i + 1}`, total: 10 - i,
  }));
  const adopciones = Array.from({ length: 4 }, (_, i) => ({
    id: i + 1, mascota: `Mascota ${i + 1}`, fecha: '2026-11-25', foto: null,
  }));
  const usuarios = Array.from({ length: 4 }, (_, i) => ({
    id: i + 1, nombre: `Usuario ${i + 1}`, creadoEn: '2026-11-25T12:00:00',
  }));
  await page.route('**/api/acceso/administracion/inicio/**', route => {
    const params = new URL(route.request().url()).searchParams;
    const masAdopciones = !params.has('pagina_adopciones');
    const masAlbergues = !params.has('pagina_ranking');
    return route.fulfill({ json: {
      total_adopciones: 4, total_albergues: 6,
      adopciones_recientes: masAdopciones ? adopciones.slice(0, 3) : adopciones.slice(3),
      albergues: masAlbergues ? albergues.slice(0, 5) : albergues.slice(5),
      mas_adopciones: masAdopciones, mas_albergues: masAlbergues,
    } });
  });
  await page.route('**/api/admin/usuarios/resumen*', route => {
    const segunda = new URL(route.request().url()).searchParams.has('pagina');
    return route.fulfill({ json: { total: 4, recientes: segunda ? usuarios.slice(3) : usuarios.slice(0, 3) } });
  });
  await login(page, 'ADMIN');
  const home = page.getByRole('region', { name: 'Bienvenido al Panel de Control' });
  await expect(home.getByRole('link', { name: /Ver todas|Ver ranking/ })).toHaveCount(0);
  for (const [nombre, iniciales, siguiente] of [
    ['Ranking de albergues', 5, 'Refugio 6'],
    ['Adopciones recientes', 3, 'Mascota 4'],
    ['Usuarios recientes', 3, 'Usuario 4'],
  ]) {
    const lista = home.getByRole('group', { name: nombre });
    await expect(lista).toHaveCSS('overflow-y', 'scroll');
    if (width === 1440 && nombre === 'Ranking de albergues') {
      await expect(lista.locator('li')).toHaveCount(iniciales + 1);
      continue;
    }
    await expect(lista.locator('li')).toHaveCount(iniciales);
    await lista.focus();
    await lista.press('End');
    await expect(lista.locator('li')).toHaveCount(iniciales + 1);
    await lista.press('End');
    await expect(lista.getByText(siguiente, { exact: true })).toBeInViewport();
    await lista.press('Home');
    await expect.poll(() => lista.evaluate(element => element.scrollTop)).toBe(0);
  }
});
const adminDestinations = [
  ['Inicio', '/administracion', 'Bienvenido al Panel de Control'],
  ['Albergues y responsables', '/administracion/albergues', 'Albergues y responsables'],
  ['Roles y cuentas', '/administracion/usuarios', 'Roles y cuentas'],
  ['Registro de actividad', '/administracion/auditoria', 'Registro de actividad'],
  ['Analítica de adopciones', '/administracion/analitica/adopciones', 'Análisis de adopciones'],
  ['Revisión de identidad', '/administracion/verificaciones-kyc', 'Revisión de identidad'],
  ['Revisión de historias', '/administracion/casos-exito', 'Revisión de historias'],
  ['Configurar pesos de compatibilidad', '/administracion/compatibilidad', 'Configurar pesos de compatibilidad'],
  ['Configuración global', '/administracion/configuracion-global', 'Configuración global'],
];
const adopterNav = page => page.getByRole('navigation', { name: 'Navegación del adoptante', includeHidden: true });
const guideCelebration = page => page.locator('.adoption-guide__feedback p');
async function adopterLink(page, name) {
  const toggle = page.getByRole('button', { name: 'Abrir menú de navegación' });
  if (await toggle.isVisible()) await toggle.click();
  await adopterNav(page).getByRole('link', { name, exact: true }).click();
}
async function adoptionStep(page, label) {
  const back = page.getByRole('button', { name: 'Volver a la guía' });
  if (await back.isVisible()) await back.click();
  const guide = page.getByRole('list', { name: 'Pasos de la guía' });
  if (!new URL(page.url()).pathname.startsWith('/adoptante/mi-perfil')) {
    if (page.viewportSize().width < 1180) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
    await adopterNav(page).getByRole('link', { name: 'Mi perfil', exact: true }).click();
  }
  await guide.getByRole('link', { name: new RegExp(label) }).click();
}
const shelterNav = page => page.getByRole('navigation', { name: 'Navegación del albergue', includeHidden: true });
async function shelterProfile(page) {
  const account = page.getByRole('button', { name: 'Abrir menú de usuario' });
  await account.click();
  await page.locator('#workspace-account-menu').getByRole('link', { name: 'Perfil del albergue' }).click();
}
async function openShelterMenu(page) {
  const toggle = page.getByRole('button', { name: 'Abrir menú de navegación' });
  if (await toggle.isVisible()) await toggle.click();
  await expect(shelterNav(page)).toBeVisible();
}
async function shelterLink(page, name) {
  await openShelterMenu(page);
  await shelterNav(page).getByRole('link', { name, exact: true }).click();
}
async function fits(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const small = await page.locator('.workspace-header button:visible, .favorite-heart:visible').evaluateAll(nodes => nodes.filter(n => n.getBoundingClientRect().height < 43).length);
  expect(small).toBe(0);
}

for (const size of sizes) for (const role of ['ADOPTANTE', 'ALBERGUE', 'ADMIN']) {
  test(`${role} · ${size.name}: navegación, funciones y teclado`, async ({ page }, testInfo) => {
    await page.setViewportSize(size); const state = await mockApis(page, role); const errors = [];
    page.on('pageerror', e => errors.push(e.message)); await login(page, role); await fits(page);
    await page.screenshot({ path: testInfo.outputPath(`${role.toLowerCase()}-${size.name}.png`), fullPage: true });
    if (role === 'ADOPTANTE') {
      const hero = page.getByRole('region', { name: 'Un hogar cambia su mundo. Y también el tuyo.' });
      await expect(hero).toBeVisible();
      await expect(hero.getByRole('link', { name: 'Explorar mascotas', exact: true })).toHaveAttribute('href', '#catalogo');
      for (const image of await hero.locator('img').all()) {
        await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
      }
      await expect(page.locator('.adoption-carousel')).toHaveCount(0);
    }
    if (role === 'ADOPTANTE') {
      const dogs = page.getByRole('region', { name: 'Resultados de perros' });
      await expect(dogs.getByText('8 mascotas encontradas')).toBeVisible();
      const filters = page.locator('details.catalog-filters');
      if (!await filters.evaluate(element => element.open)) await filters.locator('summary').click();
      await page.getByLabel('Buscar mascota o albergue').fill('Luna');
      await page.getByRole('button', { name: 'Buscar', exact: true }).click();
      await expect(dogs.getByText('2 mascotas encontradas')).toBeVisible();
      await page.getByRole('button', { name: 'Limpiar filtros', exact: true }).click();
      await expect(dogs.getByText('8 mascotas encontradas')).toBeVisible();
      const heart = dogs.getByRole('button', { name: 'Guardar Luna en favoritos', exact: true }); await expect(heart).toBeEnabled(); await heart.click();
      await expect(dogs.getByRole('button', { name: 'Quitar Luna de favoritos', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await adopterLink(page, 'Favoritos');
      await expect(page.getByRole('heading', { name: 'Luna', exact: true })).toBeVisible(); await page.getByRole('button', { name: 'Quitar Luna de favoritos', exact: true }).click(); await expect(page.getByText(/Aún no tienes favoritos/)).toBeVisible();
      await adoptionStep(page, 'Mi cuestionario');
      await page.getByRole('button', { name: 'Revisar mis respuestas' }).click();
      await page.getByRole('textbox', { name: 'Describe tu vivienda' }).fill('Departamento'); await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click(); await expect(page.getByText('Borrador guardado. Puedes continuar después.', { exact: true })).toBeVisible();
      await adoptionStep(page, 'Disponibilidad'); await expect(page.getByRole('heading', { name: 'Disponibilidad semanal', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Agregar mi primer horario' }).click();
      await page.getByRole('button', { name: 'Guardar franja', exact: true }).click();
      await expect(guideCelebration(page)).toBeVisible();
      await fits(page);
      await adoptionStep(page, 'Autorizaciones');
      const revoke = page.getByRole('button', { name: 'Quitar acceso a Refugio Esperanza' });
      await revoke.click();
      const allow = page.getByRole('button', { name: 'Volver a dar acceso' });
      await allow.click();
      const modal = page.getByRole('dialog', { name: '¿Compartir tu cuestionario con Refugio Esperanza?' });
      await expect(modal).toBeVisible();
      await modal.getByRole('button', { name: 'Cancelar' }).focus();
      await page.keyboard.press('Tab');
      const confirm = modal.getByRole('button', { name: 'Dar acceso', exact: true });
      await expect(confirm).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(modal).toHaveCount(0);
      await expect(allow).toBeFocused();
      await allow.click();
      await confirm.click();
      await page.getByRole('button', { name: /^Con acceso/ }).click();
      await expect(revoke).toBeVisible();
      await page.getByRole('button', { name: 'Volver a la guía' }).click();
      await adopterLink(page, 'Mis solicitudes');
      page.on('dialog', d => d.accept()); await page.getByRole('button', { name: 'Cancelar solicitud', exact: true }).click(); await expect(page.getByText('Cancelada', { exact: true })).toBeVisible();
    } else if (role === 'ALBERGUE') {
      await shelterProfile(page);
      const name = page.getByLabel('Nombre del albergue', { exact: true });
      await name.fill('');
      await page.getByRole('button', { name: 'Guardar perfil', exact: true }).click();
      await expect(name).toHaveAttribute('aria-invalid', 'true');
      await expect(name).toHaveAccessibleDescription('Ingresa el nombre del albergue.');
      await expect(name).toBeFocused();
      await name.fill('Refugio Esperanza actualizado');
      await name.evaluate(input => {
        input.form.requestSubmit();
        input.form.requestSubmit();
      });
      await expect(page.getByText('Información del albergue guardada.', { exact: true })).toBeVisible();
      expect(state.writes.filter(({ path, method }) => path === '/api/albergues/1/' && method === 'PATCH')).toHaveLength(1);
      await expect(page.getByRole('heading', { name: 'Infraestructura', exact: true })).toBeVisible();
      await page.getByLabel('Nombre del área').fill('Patio de prueba');
      await page.getByRole('button', { name: 'Agregar área' }).click();
      await expect(page.getByText('Área guardada.', { exact: true })).toBeVisible();
      const area = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Patio de prueba' }) });
      await expect(area.getByText(/Capacidad sin indicar/)).toBeVisible();
      await area.getByRole('button', { name: 'Editar área' }).click();
      await expect(page.getByLabel('Nombre del área')).toBeFocused();
      await page.getByLabel('Capacidad del área').fill('0');
      await page.getByRole('button', { name: 'Actualizar área', exact: true }).click();
      await expect(area.getByText(/Capacidad: 0/)).toBeVisible();
      await shelterLink(page, 'Respuestas del chatbot');
      await page.getByLabel('Pregunta clave').fill('¿Cómo visitar el refugio?');
      await page.getByLabel('Respuesta pública').fill('Escríbenos para coordinar tu visita.');
      await page.getByRole('button', { name: 'Agregar respuesta' }).click();
      await expect(page.getByText('Respuesta automática guardada.', { exact: true })).toBeVisible();
      await shelterLink(page, 'Necesidades y donaciones');
      const need = page.getByRole('region', { name: 'Publicar necesidad' });
      await need.getByLabel('Título').fill('Alimento seco');
      await need.getByLabel('Cantidad objetivo').fill('10');
      await need.getByLabel('Unidad').fill('kg');
      await page.getByRole('button', { name: 'Publicar necesidad' }).click();
      await expect(page.getByText('Necesidad guardada.', { exact: true })).toBeVisible();
      const donation = page.getByRole('region', { name: 'Registrar aporte recibido' });
      await donation.getByLabel('Necesidad relacionada').selectOption('1');
      await donation.getByLabel('Descripción').fill('Bolsa de alimento');
      await donation.getByLabel('Cantidad', { exact: true }).fill('2');
      await page.getByRole('button', { name: 'Registrar aporte' }).click();
      await expect(page.getByText('Aporte registrado de forma privada.', { exact: true })).toBeVisible();
      await shelterLink(page, 'Seguimiento posadopción');
      await page.getByRole('link', { name: /Copito.*Expediente/ }).click();
      await page.getByLabel('Tipo de actividad').selectOption('VISITA');
      await page.getByLabel('Fecha y hora (Lima)', { exact: true }).fill('2040-11-01T10:00');
      await page.getByRole('button', { name: 'Añadir al cronograma' }).click();
      await expect(page.getByText('Actividad añadida al cronograma.', { exact: true })).toBeVisible();
      await shelterLink(page, 'Solicitudes');
      await page.getByRole('button', { name: 'Ver solicitud de adopción' }).click();
      const solicitud = page.getByRole('dialog', { name: 'Solicitud de adopción' });
      await solicitud.getByRole('button', { name: 'Observar', exact: true }).click();
      await expect(solicitud.locator('footer').getByRole('alert')).toContainText('Escribe el motivo');
      await solicitud.getByLabel('Motivo de la decisión').fill('Coordinar visita.');
      await solicitud.getByRole('button', { name: 'Observar', exact: true }).click();
      await expect(solicitud.getByText('OBSERVADA', { exact: true })).toBeVisible();
      await solicitud.getByRole('button', { name: 'Cerrar', exact: true }).click();
      await shelterLink(page, 'Eventos de adopción'); await expect(page.getByRole('button', { name: 'Publicar evento', exact: true })).toBeVisible();
      await page.getByLabel('Título del evento').fill('Evento de interfaz');await page.getByLabel('Descripción del evento').fill('Prueba de publicación sin escribir datos reales.');await page.getByLabel('Inicio del evento').fill('2040-11-01T10:00');await page.getByLabel('Fin del evento').fill('2040-11-01T12:00');await page.getByLabel('Ubicación del evento').fill('Lima');await page.getByLabel('Contacto público del evento').fill('refugio@example.test');await page.getByRole('button',{name:'Publicar evento',exact:true}).click();
      const eventCard=page.locator('article').filter({has:page.getByRole('heading',{name:'Evento de interfaz',exact:true})});await expect(eventCard).toBeVisible();page.on('dialog',dialog=>dialog.accept());await eventCard.getByRole('button',{name:'Cancelar evento',exact:true}).click();await expect(eventCard.getByText('Cancelado',{exact:true})).toBeVisible();await fits(page);
    } else {
      const home = page.getByRole('region', { name: 'Bienvenido al Panel de Control' });
      await expect(home.locator('.admin-home__metric dd:first-of-type')).toHaveText(['2', '1', '20']);
      await expect(home.getByRole('region', { name: 'Ranking de albergues' })).toContainText('Refugio Esperanza');
      await expect(home.getByRole('region', { name: 'Adopciones recientes' })).toContainText('Copito');
      for (const nombre of ['Ranking de albergues', 'Adopciones recientes']) {
        await expect(home.getByRole('group', { name: nombre })).toHaveCSS('overflow-y', 'scroll');
      }
      if (size.width >= 1024) {
        const ranking = home.getByRole('region', { name: 'Ranking de albergues' });
        const [card, scroll] = await Promise.all([
          ranking.boundingBox(), ranking.getByRole('group').boundingBox(),
        ]);
        expect(card.y + card.height - (scroll.y + scroll.height)).toBeLessThan(25);
      }
      const toggle = page.getByRole('button', { name: 'Abrir menú de navegación' });
      const mobile = size.width < 1180;
      if (mobile) await toggle.click();
      await adminNav(page).getByRole('link', { name: 'Albergues y responsables', exact: true }).click();
      await page.getByRole('button', { name: 'Registrar albergue', exact: true }).click(); await expect(page.getByRole('region', { name: 'Formulario de albergue' })).toBeVisible(); await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await page.getByRole('article', { name: 'Refugio Esperanza', exact: true }).getByRole('button', { name: 'Ver', exact: true }).click(); await expect(page.getByRole('dialog', { name: 'Refugio Esperanza', exact: true })).toBeVisible(); await expect(page.getByRole('button',{name:'Cerrar detalle',exact:true})).toBeFocused();await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Cerrar detalle',exact:true})).toBeFocused();await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
      const nav = adminNav(page);
      await expect(page.locator('.workspace-header .workspace-nav')).toHaveCount(0);
      const navegacionInterna = page.locator('#herramientas-admin').getByRole('navigation');
      await expect(navegacionInterna).toHaveCount(1);
      await expect(navegacionInterna).toHaveAccessibleName('Páginas de albergues');
      await expect(nav.locator('a')).toHaveCount(adminDestinations.length);
      let posicionEncabezado;
      for (const [label, path, heading] of adminDestinations) {
        if (mobile) await toggle.click();
        await nav.getByRole('link', { name: label, exact: true }).click();
        await expect(page).toHaveURL(path);
        await expect(page.getByRole('heading', { name: heading, level: 1, exact: true })).toBeVisible();
        if (adminDestinations.slice(1, 7).some(destino => destino[1] === path)) {
          const tarjeta = page.locator('.admin-section-header');
          await expect(tarjeta.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
          const posicion = await tarjeta.evaluate(elemento => {
            const { x, y, width, height } = elemento.getBoundingClientRect();
            return [x + scrollX, y + scrollY, width, height].map(Math.round);
          });
          posicionEncabezado ??= posicion;
          expect(posicion).toEqual(posicionEncabezado);
          if (size.width > 650) await expect(tarjeta.locator('img')).toBeVisible();
          else await expect(tarjeta.locator('img')).toBeHidden();
        }
        await expect(nav.locator('[aria-current="page"]')).toHaveText(label);
        if (mobile) {
          await expect(nav).toBeHidden();
          await expect(page.locator('#contenido-principal')).toBeFocused();
        }
        await fits(page);
      }

      await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
      await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
      await page.keyboard.press('Escape');
    }
    if (role === 'ALBERGUE') {
      await openShelterMenu(page);
      await expect(shelterNav(page).locator('[aria-current="page"]')).toHaveText('Eventos de adopción');
      if (size.width < 1180) {
        await shelterNav(page).getByRole('link', { name: 'Inicio', exact: true }).focus();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: 'Abrir menú de navegación' })).toBeFocused();
      }
    } else if (role === 'ADOPTANTE') {
      const toggle = page.getByRole('button', { name: 'Abrir menú de navegación' });
      const active = adopterNav(page).getByRole('link', { name: 'Mis solicitudes' });
      if (size.width < 1180) {
        await toggle.focus();
        await page.keyboard.press('ArrowDown');
        await expect(active).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(toggle).toBeFocused();
        await expect(adopterNav(page)).toBeHidden();
      } else {
        await expect(active).toHaveAttribute('aria-current', 'page');
      }
    } else {
      const nav = adminNav(page);
      const active = nav.locator('[aria-current="page"]');
      const toggle = page.getByRole('button', { name: 'Abrir menú de navegación' });
      if (size.width < 1180) {
        await toggle.press('ArrowDown');
        await expect(active).toBeFocused();
        await page.screenshot({ path: testInfo.outputPath(`admin-menu-${size.name}.png`) });
        await page.keyboard.press('Escape');
        await expect(toggle).toBeFocused();
        await expect(nav).toBeHidden();
      } else {
        await nav.getByRole('link', { name: 'Configurar pesos de compatibilidad' }).focus();
        await page.keyboard.press('Tab');
        await expect(active).toBeFocused();
        await expect(active).toHaveCSS('outline-style', 'solid');
      }
    }
    expect(errors).toEqual([]); expect(state.unknown).toEqual([]);
  });
}

for (const viewport of [{ width: 1672, height: 941 }, { width: 834, height: 1112 }, { width: 390, height: 844 }]) {
  test(`inicio de albergue en ${viewport.width}px: historias, indicadores, agenda y atajos`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.clock.setFixedTime(new Date('2026-11-27T17:00:00Z'));
    const { unknown } = await mockApis(page, 'ALBERGUE', true, true);
    await page.route('**/api/asistente/chat', async route => {
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON()).toEqual({
        messages: [{ role: 'user', text: '¿Cómo registro una mascota?' }], platform: 'web',
      });
      await route.fulfill({ json: { reply: 'Abre Mascotas registradas para añadir una mascota.' } });
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await login(page, 'ALBERGUE');
    const heading = page.getByRole('heading', { name: 'Panel del albergue' });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS('font-family', /^["']?Nunito["']?,/);
    await expect(heading).toHaveCSS('font-weight', '800');
    await expect(heading).toHaveCSS('color', 'rgb(7, 92, 71)');
    const mosaic = page.getByRole('region', { name: 'Cada adopción empieza aquí.' });
    await expect(mosaic.getByRole('heading', { level: 3 })).toHaveText(['Bruno', 'Luna', 'Milo']);
    await expect(mosaic.getByRole('heading', { name: 'Bruno' })).toHaveCSS('color', 'rgb(255, 255, 255)');
    for (const [name, photo] of [['Bruno', 4], ['Luna', 5], ['Milo', 6]]) {
      const image = mosaic.getByRole('img', { name: `Foto de la historia de ${name}` });
      await expect(image).toHaveAttribute('src', new RegExp(`imagen_${photo}\.png$`));
      await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    }
    const summary = page.getByRole('region', { name: 'Resumen de adopciones' });
    await expect(summary.getByRole('heading', { level: 2 })).toHaveCSS('color', 'rgb(7, 92, 71)');
    const [pageTitleSize, sectionTitleSize] = await Promise.all(
      [heading, summary.getByRole('heading', { level: 2 })].map(title =>
        title.evaluate(element => parseFloat(getComputedStyle(element).fontSize))
      )
    );
    expect(pageTitleSize).toBeGreaterThan(sectionTitleSize);
    await expect(summary.locator('article strong')).toHaveText(['8', '6', '12']);
    await expect(summary).toContainText('La más antigua espera hace 5 días.');
    await expect(summary).toContainText('Mes anterior: 9');
    const recent = page.getByRole('region', { name: 'Solicitudes recientes' });
    await expect(recent.locator('li strong')).toHaveText(['Nube', 'Milo', 'Luna']);
    await expect(recent.getByRole('link', { name: /Nube/ })).toHaveAttribute('href', '/albergue/solicitudes?solicitud=24');

    const agenda = page.getByRole('complementary', { name: 'Agenda' });
    const calendar = agenda.getByRole('region', { name: 'Calendario del albergue' });
    await expect(calendar.getByRole('button', { name: /viernes, 27 de noviembre.*2 actividades/i })).toHaveAttribute('aria-pressed', 'true');
    await expect(agenda.getByRole('link', { name: /Revisar el reporte de Bruno/ })).toContainText('10:30');
    await expect(agenda.getByRole('link', { name: /Jornada de adopción/ })).toContainText('16:00');
    const headingBox = await heading.boundingBox();
    const agendaBox = await agenda.boundingBox();
    if (viewport.width > 1180) {
      await expect(page.getByRole('navigation', { name: 'Navegación del albergue' })).toBeVisible();
      expect(agendaBox.x).toBeGreaterThan(headingBox.x + headingBox.width);
    } else {
      await expect(page.getByRole('button', { name: 'Abrir menú de navegación' })).toBeVisible();
      expect(agendaBox.y).toBeGreaterThan(headingBox.y + headingBox.height);
    }
    await fits(page);
    await page.screenshot({ path: testInfo.outputPath('inicio-albergue.png'), fullPage: true, animations: 'disabled' });
    const surface = summary.locator('article').first();
    await expect(surface).toHaveCSS('backdrop-filter', 'blur(8px)');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    await expect(surface).toHaveCSS('backdrop-filter', 'none');
    await expect(surface).toHaveCSS('background-color', 'rgb(244, 251, 247)');
    await expect(summary.getByRole('heading', { level: 2 })).toBeVisible();
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    await cdp.detach();

    if (viewport.width < 1180) {
      await page.getByRole('navigation', { name: 'Ruta de navegación' }).getByRole('link', { name: 'Agenda' }).click();
      await expect(agenda.getByRole('heading', { name: 'Agenda', exact: true })).toBeInViewport();
    }
    const events = agenda.getByRole('button', { name: 'Eventos', exact: true });
    await events.focus();
    await page.keyboard.press('Enter');
    await expect(events).toHaveAttribute('aria-pressed', 'true');
    await expect(agenda.getByRole('link', { name: /Revisar el reporte de Bruno/ })).toHaveCount(0);
    await expect(agenda.getByRole('link', { name: /Jornada de adopción/ })).toBeVisible();
    await calendar.getByRole('button', { name: 'Mes siguiente' }).click();
    await expect(calendar.getByRole('heading')).toHaveText('diciembre de 2026');
    await expect(agenda.getByText('Sin actividades para esta fecha.')).toBeVisible();
    await calendar.getByRole('button', { name: 'Mes anterior' }).click();
    const messages = agenda.getByRole('link', { name: 'Mensajes, 3 sin leer' });
    const assistant = agenda.getByRole('button', { name: 'Abrir asistente Petly' });
    await expect(page.getByRole('button', { name: 'Abrir asistente Petly' })).toHaveCount(1);
    await expect(page.locator('.shelter-dashboard').getByRole('link', { name: /^Mensajes/ })).toHaveCount(1);
    await expect(messages).toHaveAttribute('href', '/albergue/mensajes');
    await expect(messages.locator('.mensajes-flotante__contador')).toHaveText('3');
    await expect(messages.locator('img')).toHaveAttribute('src', '/images/mensajes-gatito.gif');
    await expect(assistant.locator('img')).toHaveAttribute('src', '/images/asistente-petly.png');
    const followups = agenda.getByRole('link', { name: 'Ver seguimientos' });
    const [card, calendarBox, eventBox, followupsBox, messagesBox, assistantBox] = await Promise.all(
      [agenda, calendar, agenda.getByRole('link', { name: /Jornada de adopción/ }), followups, messages, assistant]
        .map(element => element.boundingBox())
    );
    expect(messagesBox.x - card.x).toBeLessThan(32);
    expect(card.x + card.width - assistantBox.x - assistantBox.width).toBeLessThan(32);
    expect(messagesBox.x + messagesBox.width).toBeLessThan(assistantBox.x);
    for (const box of [messagesBox, assistantBox]) {
      expect(box.y).toBeGreaterThan(Math.max(...[calendarBox, eventBox, followupsBox].map(item => item.y + item.height)));
      expect(card.y + card.height - box.y - box.height).toBeLessThan(36);
    }
    await followups.focus();
    await page.keyboard.press('Tab');
    await expect(messages).toBeFocused();
    await expect(messages).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Tab');
    await expect(assistant).toBeFocused();
    await expect(assistant).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Asistente Petly' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /Cómo registro una mascota/ }).click();
    await expect(dialog.getByRole('log')).toContainText('Abre Mascotas registradas para añadir una mascota.');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(assistant).toBeFocused();
    await agenda.getByRole('link', { name: /Jornada de adopción/ }).click();
    await expect(page).toHaveURL('/albergue/eventos#evento-1');
    await expect(page.getByRole('heading', { name: 'Jornada de adopción' })).toBeVisible();
    await page.goBack();
    await messages.press('Enter');
    await expect(page).toHaveURL('/albergue/mensajes');
    await expect(page.getByRole('main').getByRole('heading', { name: 'Mensajes', exact: true })).toBeVisible();
    await page.goBack();
    const quick = page.getByRole('region', { name: 'Accesos rápidos' });
    await expect(quick.getByRole('link', { name: 'Publicar evento' })).toHaveAttribute('href', '/albergue/eventos#publicar-evento');
    await expect(quick.getByRole('link', { name: 'Publicar necesidad' })).toHaveAttribute('href', '/albergue/necesidades#publicar-necesidad');
    await quick.getByRole('link', { name: 'Registrar mascota' }).click();
    await expect(page).toHaveURL('/albergue/registrar-mascota');
    await expect(page.getByRole('heading', { name: 'Registrar mascota' })).toBeVisible();
    expect(errors).toEqual([]);
    expect(unknown).toEqual([]);
  });
}

const shelterDestinations = [
  ['Perfil del albergue', '/albergue/perfil', initialShelter.nombre],
  ['Preparar Publicaciones', '/albergue/publicaciones', 'Preparar Publicaciones'],
  ['Mi galería', '/albergue/galeria', 'Mi galería'],
  ['Respuestas del chatbot', '/albergue/respuestas-chatbot', 'Respuestas automáticas del chatbot'],
  ['Mascotas registradas', '/albergue/mascotas', 'Mascotas registradas'],
  ['Registrar mascota', '/albergue/registrar-mascota', 'Registrar mascota'],
  ['Solicitudes', '/albergue/solicitudes', 'Solicitudes de adopción'],
  ['Mensajes', '/albergue/mensajes', 'Mensajes'],
  ['Perfiles autorizados', '/albergue?seccion=perfiles', 'Perfiles autorizados'],
  ['Seguimiento posadopción', '/albergue/seguimientos', 'Seguimiento posadopción'],
  ['Revisar historias de adopción', '/albergue/casos-exito', 'Revisión de historias de adopción'],
  ['Testimonios destacados', '/albergue/testimonios', 'Testimonios destacados'],
  ['Eventos de adopción', '/albergue/eventos', 'Eventos de adopción'],
  ['Necesidades y donaciones', '/albergue/necesidades', 'Necesidades y donaciones'],
  ['Inicio', '/albergue', 'Panel del albergue'],
];

for (const size of [sizes[0], sizes[2]]) {
  test(`mascotas registradas en ${size.name}: fotos y acciones en dos caras`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await mockApis(page, 'ALBERGUE');
    let items = [
      { id: 1, nombre: 'Luna', foto_principal: '/media/prueba-luna.png', estado: 'DISPONIBLE', descripcion: 'Le gusta pasear.',
        especie: 'PERRO', raza: 'Mestiza', edad_anos: 2, edad_meses: 9, tamanio: 'GRANDE', temperamento: 'POR_EVALUAR', energia: 'ALTA' },
      { id: 2, nombre: 'Nube', foto_principal: '/media/prueba-nube.png', estado: 'EN_PROCESO' },
    ];
    await page.route('**/media/prueba-luna.png', route =>
      route.fulfill({ path: 'public/images/carruseles/imagen_4.png' }));
    await page.route('**/media/prueba-nube.png', route =>
      route.fulfill({ path: 'public/images/carruseles/imagen_5.png' }));
    await page.route('**/api/mascotas/?page=1', route => route.fulfill({ json: { results: items, next: null } }));
    await page.route('**/api/mascotas/1/', route => route.fulfill({ json: items[0] }));
    await page.route('**/api/mascotas/1/cambiar-estado/', route => {
      items[0] = { ...items[0], ...route.request().postDataJSON() };
      return route.fulfill({ json: items[0] });
    });
    await page.route('**/api/mascotas/2/', route => {
      expect(route.request().method()).toBe('DELETE');
      items = items.filter(pet => pet.id !== 2);
      return route.fulfill({ status: 204 });
    });
    await login(page, 'ALBERGUE');
    if (size.width < 1180) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
    const nav = shelterNav(page);
    await nav.getByRole('link', { name: 'Mascotas registradas' }).click();
    await expect(page).toHaveURL('/albergue/mascotas');
    await expect(page.locator('#registrar-mascota')).toHaveCount(0);
    const luna = page.getByRole('article', { name: 'Luna' });
    const nube = page.getByRole('article', { name: 'Nube' });
    for (const [name, card, filename] of [['Luna', luna, 'luna'], ['Nube', nube, 'nube']]) {
      const image = card.getByRole('img', { name: `Fotografía de ${name}` });
      await image.scrollIntoViewIfNeeded();
      await expect(image).toHaveAttribute('src', new RegExp(`/media/prueba-${filename}\\.png$`));
      await expect.poll(() => image.evaluate(node => node.complete && node.naturalWidth > 0)).toBe(true);
      await expect(card.getByRole('link', { name: 'Editar mascota' })).toHaveCount(0);
    }
    const dimensions = await Promise.all([luna.boundingBox(), nube.boundingBox()]);
    expect(dimensions[0].width).toBe(dimensions[1].width);
    expect(dimensions[0].height).toBe(dimensions[1].height);
    await fits(page);
    const assistant = page.getByRole('button', { name: 'Petly-Asistente', exact: true });
    await expect(assistant).toHaveCSS('position', 'fixed');
    const assistantPosition = await assistant.boundingBox();
    const cards = page.getByRole('region', { name: 'Mascotas de mi albergue' });
    await cards.evaluate(grid => {
      grid.style.setProperty('--petly-portrait-height', '42rem');
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    expect(await assistant.boundingBox()).toEqual(assistantPosition);
    await cards.evaluate(grid => grid.style.removeProperty('--petly-portrait-height'));
    const flip = luna.getByRole('button', { name: 'Ver opciones de Luna' });
    await flip.press('Enter');
    const back = luna.getByRole('button', { name: 'Volver a la foto de Luna' });
    await expect(back).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(luna.getByRole('button', { name: 'Ver mascota' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(flip).toBeFocused();
    await flip.click();
    await expect(luna).toHaveAttribute('data-flipped', 'true');
    await expect.poll(() => luna.locator('.shelter-pet-card__inner')
      .evaluate(element => new DOMMatrix(getComputedStyle(element).transform).m11)).toBe(-1);
    await expect(luna.getByRole('button', { name: 'Generar afiche con IA' })).toBeEnabled();
    await expect(luna.getByRole('link', { name: 'Editar mascota' })).toHaveAttribute('href', '/albergue/mascotas/1/editar');
    await luna.getByRole('button', { name: 'Ver mascota' }).click();
    const detalle = page.getByRole('dialog', { name: 'Luna' });
    await expect(detalle).toContainText('Le gusta pasear.');
    await expect(detalle.getByText('2 años y 9 meses', { exact: true })).toBeVisible();
    const fotoDetalle = detalle.getByRole('img', { name: 'Fotografía de Luna' });
    await expect.poll(() => fotoDetalle.evaluate(node => node.complete && node.naturalWidth > 0)).toBe(true);
    expect(await detalle.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await detalle.screenshot({ path: testInfo.outputPath('detalle-mascota.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Luna' })).toHaveCount(0);
    page.on('dialog', dialog => dialog.accept());
    await luna.getByRole('button', { name: 'Cambiar a ADOPTADO' }).click();
    await expect(luna.getByText('ADOPTADO', { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('mascotas-registradas.png'), fullPage: true });
    await nube.getByRole('button', { name: 'Ver opciones de Nube' }).click();
    await nube.getByRole('button', { name: 'Eliminar mascota' }).click();
    await expect(nube).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(luna.locator('.shelter-pet-card__inner')).toHaveCSS('transition-duration', '0s');
    await shelterLink(page, 'Registrar mascota');
    await expect(page).toHaveURL('/albergue/registrar-mascota');
    await expect(page.locator('#registrar-mascota')).toBeVisible();
    await expect(page.locator('.shelter-pets__grid')).toHaveCount(0);
  });
}

for (const size of [sizes[0], sizes[2]]) {
  test(`menú lateral compartido en ${size.name}: todas las rutas y formularios`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    const { unknown } = await mockApis(page, 'ALBERGUE', false, true);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await login(page, 'ALBERGUE');
    const nav = shelterNav(page);
    const main = page.getByRole('main');
    const toggle = page.getByRole('button', { name: 'Abrir menú de navegación' });
    const mobile = size.width < 1180;
    await expect(main.getByRole('heading', { name: 'Panel del albergue' })).toBeVisible();
    await openShelterMenu(page);
    await expect(nav.getByRole('link', { name: 'Mensajes', exact: true })).toHaveAccessibleDescription('3 sin leer');
    await expect(nav.getByRole('link', { name: 'Revisar historias de adopción', exact: true }))
      .toHaveAccessibleDescription('2 pendientes de revisión');
    const menuSurface = mobile ? nav : page.getByRole('banner');
    const selection = nav.locator('[aria-current="page"]');
    await expect(menuSurface).toHaveCSS('background-color', 'rgb(15, 81, 50)');
    await expect(nav.getByRole('link', { name: /Datos del albergue|Infraestructura/ })).toHaveCount(0);
    const inactive = nav.getByRole('link', { name: 'Respuestas del chatbot' });
    await expect(inactive).toHaveCSS('color', 'rgb(244, 250, 246)');
    await expect(inactive.locator('svg')).toHaveCSS('stroke', 'rgb(244, 250, 246)');
    await expect(selection).toHaveCSS('background-color', 'rgb(223, 240, 229)');
    await expect(selection).toHaveCSS('color', 'rgb(15, 81, 50)');
    await expect(selection.locator('svg')).toHaveCSS('stroke', 'rgb(15, 81, 50)');
    await expect(selection).toHaveCSS('font-weight', '600');
    await expect(selection).toHaveCSS('border-radius', '9999px 0px 0px 9999px');
    for (const pseudo of ['before', 'after']) {
      await expect(selection).toHaveCSS('width', '20px', { pseudo });
      await expect(selection).toHaveCSS('height', '20px', { pseudo });
      await expect(selection).toHaveCSS('right', '0px', { pseudo });
      await expect(selection).toHaveCSS('background-image', /^radial-gradient.*rgb\(223, 240, 229\)/, { pseudo });
    }
    await page.screenshot({ path: testInfo.outputPath(`albergue-menu-${size.name}.png`) });
    if (mobile) await page.keyboard.press('Escape');
    for (const [link, path, heading] of shelterDestinations) {
      await shelterLink(page, link);
      await expect(page).toHaveURL(path);
      const title = main.getByRole('heading', { name: heading, exact: true });
      await expect(title).toBeVisible();
      const portadaOscura = path === '/albergue/publicaciones' || path === '/albergue/galeria';
      await expect(title).toHaveCSS('color', portadaOscura ? 'rgb(255, 255, 255)' : 'rgb(7, 92, 71)');
      await expect(title).toHaveCSS('font-family', /^["']?Nunito["']?,/);
      await expect(main.getByRole('heading', { name: /^(Permanencia promedio|Conversión de solicitudes)$/i })).toHaveCount(0);
      await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toHaveCount(0);
      const tools = page.locator('.workspace-header__tools');
      const toolsBox = await tools.boundingBox();
      const mainBox = await main.boundingBox();
      const rightEdge = !mobile && path === '/albergue'
        ? (await page.getByRole('complementary', { name: 'Agenda' }).boundingBox()).x
        : size.width;
      expect(rightEdge - (toolsBox.x + toolsBox.width)).toBeLessThan(48);
      expect(toolsBox.y).toBeLessThan(40);
      if (mobile) {
        await expect(nav).toBeHidden();
        expect(mainBox.x).toBe(0);
        expect(mainBox.width).toBeGreaterThan(size.width - 2);
      } else {
        const headerBox = await page.getByRole('banner').boundingBox();
        expect(mainBox.x - (headerBox.x + headerBox.width)).toBeGreaterThanOrEqual(0);
        expect(mainBox.x - (headerBox.x + headerBox.width)).toBeLessThan(12);
        expect(mainBox.x + mainBox.width).toBeGreaterThan(size.width - 2);
      }
      await fits(page);
      if (path === '/albergue/perfil') {
        const contact = main.getByRole('region', { name: 'Ubicación y contacto' });
        const stories = main.getByRole('region', { name: 'Testimonios destacados' });
        const [contactBox, storiesBox] = await Promise.all([contact.boundingBox(), stories.boundingBox()]);
        if (mobile) expect(storiesBox.y).toBeGreaterThanOrEqual(contactBox.y + contactBox.height);
        else expect(storiesBox.x).toBeGreaterThanOrEqual(contactBox.x + contactBox.width);
        await page.screenshot({ path: testInfo.outputPath(`perfil-albergue-${size.name}.png`), fullPage: true });
      }
      await openShelterMenu(page);
      await expect(nav.getByRole('link')).toHaveCount(shelterDestinations.length);
      await expect(selection).toHaveAccessibleName(link);
      const [selected, surface] = await Promise.all([selection.boundingBox(), menuSurface.boundingBox()]);
      expect(Math.abs((selected.x + selected.width) - (surface.x + surface.width))).toBeLessThan(0.5);
      if (mobile) {
        await page.keyboard.press('Escape');
        await expect(toggle).toBeFocused();
      }

      if (link === 'Seguimiento posadopción') {
        const cover = main.locator('.seguimiento-portada');
        await expect(cover).toHaveCSS('background-color', 'rgb(255, 255, 255)');
        await expect(cover.locator('p')).toHaveCSS('color', 'rgb(7, 92, 71)');
      }


    }
    await page.getByRole('button', { name: 'Avisos' }).click();
    await expect(page.getByText('Avisos de adopción', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
    await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await page.keyboard.press('Escape');
    await shelterProfile(page);
    await expect(page).toHaveURL('/albergue/perfil');
    await expect(main.getByRole('heading', { name: 'Editar perfil', exact: true })).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Infraestructura', exact: true })).toBeVisible();
    await fits(page);
    const support = main.locator('.shelter-workspace__support');
    await expect(support.getByRole('link', { name: /^Mensajes/ })).toHaveCount(0);
    await expect(support.locator('.shelter-quick__count')).toHaveCount(0);
    await expect(support.getByRole('button')).toHaveCount(1);
    const assistant = support.getByRole('button', { name: 'Petly-Asistente', exact: true });
    const avatar = assistant.locator('img');
    await expect(avatar).toHaveAttribute('src', '/images/asistente-petly.png');
    await expect.poll(() => avatar.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(assistant).toHaveCSS('width', mobile ? '64px' : '72px');
    await expect(avatar).toHaveCSS('animation-name', 'none');
    await expect(assistant).toHaveCSS('position', 'fixed');
    const [panelBox, assistantBox] = await Promise.all([main.boundingBox(), assistant.boundingBox()]);
    const rightInset = await main.evaluate(element => parseFloat(getComputedStyle(element).paddingRight));
    expect(Math.abs(panelBox.x + panelBox.width - assistantBox.x - assistantBox.width - rightInset)).toBeLessThan(1);
    await assistant.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(assistant).toBeFocused();
    await expect(assistant).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    const assistantDialog = page.getByRole('dialog', { name: 'Asistente Petly' });
    await expect(assistantDialog).toContainText('¿En qué te ayudo con tu albergue?');
    await page.keyboard.press('Escape');
    await expect(assistantDialog).toBeHidden();
    await expect(assistant).toBeFocused();

    const form = main.locator('.shelter-form');
    const name = form.getByLabel('Nombre del albergue');
    const address = form.getByLabel('Dirección');
    const phone = form.getByLabel('Teléfono público');
    await expect(name).toHaveCSS('border-radius', '12px');
    const [first, second] = await Promise.all([name.boundingBox(), address.boundingBox()]);
    if (mobile) expect(second.y).toBeGreaterThan(first.y);
    else {
      expect(second.width).toBeGreaterThan(first.width);
      expect((await phone.boundingBox()).width).toBeLessThan(second.width);
    }
    await page.screenshot({ path: testInfo.outputPath('datos-albergue.png'), fullPage: true });
    if (mobile) {
      await openShelterMenu(page);
      await page.screenshot({ path: testInfo.outputPath('menu-albergue.png') });
      await page.keyboard.press('Escape');
    }
    await page.goto('/albergue?seccion=infraestructura');
    await expect(page).toHaveURL('/albergue/perfil');
    await expect(main.getByRole('heading', { name: 'Editar perfil', exact: true })).toBeVisible();
    await page.goto('/albergue?seccion=mascotas');
    await expect(main.getByRole('heading', { name: /^(Permanencia promedio|Conversión de solicitudes)$/i })).toHaveCount(0);
    await expect(main.getByRole('heading', { name: 'Mascotas registradas' })).toBeVisible();
    await openShelterMenu(page);
    await expect(nav.locator('[aria-current="page"]')).toHaveText('Mascotas registradas');
    await page.goto('/albergue/seguimientos?expediente=44');
    await expect(main.getByRole('heading', { name: /Copito.*Expediente/ })).toBeVisible();
    if (mobile) {
      await toggle.focus();
      await page.keyboard.press('ArrowDown');
      await expect(selection).toBeFocused();
      await expect(selection).toHaveCSS('outline-color', 'rgb(15, 81, 50)');
      await page.keyboard.press('Escape');
      await expect(toggle).toBeFocused();
      await expect(nav).toBeHidden();
    } else {
      const active = nav.getByRole('link', { name: 'Seguimiento posadopción' });
      await expect(active).toHaveAttribute('aria-current', 'page');
      await page.reload();
      await expect(main.getByRole('heading', { name: /Copito.*Expediente/ })).toBeVisible();
      await expect(active).toHaveAttribute('aria-current', 'page');
      await nav.getByRole('link', { name: 'Perfiles autorizados' }).focus();
      await page.keyboard.press('Tab');
      await expect(active).toBeFocused();
      await expect(active).toHaveCSS('outline-style', 'solid');
      await expect(active).toHaveCSS('outline-color', 'rgb(15, 81, 50)');
      await nav.screenshot({ path: testInfo.outputPath('indicador-foco.png') });
      await page.setViewportSize({ width: size.width, height: 450 });
      await expect(nav).toBeVisible();
      expect(await nav.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
      await nav.getByRole('link', { name: 'Necesidades y donaciones' }).focus();
      expect(await nav.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    }
    await openShelterMenu(page);
    await expect(nav.locator('[aria-current="page"]')).toHaveAccessibleName('Seguimiento posadopción');
    expect(errors).toEqual([]);
    expect(unknown).toEqual([]);
  });
}

const adopterDestinations = [
  ['Explorar mascotas', 'catalogo', /Un hogar cambia su mundo/],
  ['Mis solicitudes', 'solicitudes', 'Mis solicitudes'],
  ['Mensajes', 'mensajes', 'Mensajes'],
  ['Seguimiento postadopción', 'seguimientos-postadopcion', 'Seguimiento postadopción'],
  ['Mi historia de adopción', 'casos-exito', 'Comparte tu historia de adopción'],
  ['Favoritos', 'favoritos', 'Mis favoritos'],
  ['Eventos', 'eventos', 'Eventos de adopción'],
  ['Necesidades', 'necesidades', 'Necesidades de los albergues'],
  ['Mi perfil', 'mi-perfil', 'Guía de adopción'],
];

test('Mi perfil permite iniciar el alta de un albergue desde la guía', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await mockApis(page, 'ADOPTANTE');
  await login(page, 'ADOPTANTE');
  await adopterLink(page, 'Mi perfil');
  await page.getByRole('link', { name: 'Registrar un albergue' }).click();
  await expect(page).toHaveURL('/adoptante/registro-albergue');
  await expect(page.getByRole('heading', { name: 'Registrar un albergue' })).toBeVisible();
  await expect(page.getByLabel('Nombre del albergue')).toBeVisible();
});

for (const size of [sizes[0], sizes[2]]) {
  test(`alta de albergue en ${size.name}: selecciona y envía la foto`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockApis(page, 'ADOPTANTE');
    let envios = 0;
    await page.route('**/api/albergues/mi-solicitud-alta/', async route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { solicitud: null } });
      envios++;
      expect(route.request().headers()['content-type']).toMatch(/^multipart\/form-data; boundary=/);
      expect(route.request().postData()).toContain('name="foto_perfil"; filename="refugio.png"');
      expect(route.request().postData()).toContain('Refugio Petly');
      expect(route.request().postData()).not.toContain('name="foto_url"');
      if (envios === 1) return route.fulfill({ status: 503, json: { detail: 'Error temporal al guardar.' } });
      return route.fulfill({
        status: 201, json: { id: 17, datos: { nombre: 'Refugio Petly' }, estado: 'PENDIENTE', tiene_foto: true },
      });
    });
    await login(page, 'ADOPTANTE');
    if (size.name === 'movil') await expect(page.getByRole('button', { name: 'Abrir menú de navegación' })).toBeVisible();
    await adopterLink(page, 'Mi perfil');
    await page.getByRole('link', { name: 'Registrar un albergue' }).click();

    await page.getByLabel('Nombre del albergue').fill('Refugio Petly');
    await page.getByLabel('Ubicación / dirección').fill('Av. Lima');
    await expect(page.getByLabel('URL de la foto del albergue')).toHaveCount(0);
    const foto = page.getByLabel('Subir foto del Albergue');
    await page.getByLabel('Teléfono del responsable').focus();
    await page.keyboard.press('Tab');
    await expect(foto).toBeFocused();
    await expect(page.locator('.pet-vet-dropzone')).toHaveCSS('outline-style', 'solid');
    const selector = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    await (await selector).setFiles({ name: 'texto.txt', mimeType: 'text/plain', buffer: Buffer.from('texto') });
    await expect(page.getByRole('alert')).toHaveText('Selecciona una foto JPEG o PNG.');
    const enviar = page.getByRole('button', { name: 'Enviar solicitud' });
    await enviar.click();
    expect(envios).toBe(0);

    await foto.setInputFiles({
      name: 'refugio.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWz0AAAAASUVORK5CYII=', 'base64'),
    });
    const vista = page.getByRole('img', { name: 'Vista previa: subir foto del albergue' });
    await expect(vista).toBeVisible();
    await expect.poll(() => vista.evaluate(img => img.naturalWidth)).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await enviar.click();
    await expect(page.getByText('Error temporal al guardar.')).toBeVisible();
    await expect(vista).toBeVisible();
    await expect(page.getByLabel('Nombre del albergue')).toHaveValue('Refugio Petly');
    await enviar.click();
    await expect(page.getByRole('heading', { name: '¡Felicitaciones! Tu solicitud fue enviada' })).toBeVisible();
    expect(envios).toBe(2);
  });
}

for (const size of [sizes[0], sizes[2]]) {
  test(`verificación de identidad en ${size.name}: guarda datos del DNI sin fotos`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await mockApis(page, 'ADOPTANTE', false, true);
    let saved = null;
    let saves = 0;
    await page.route('**/api/acceso/verificaciones-kyc/', async route => {
      if (route.request().method() === 'GET') {
        return route.fulfill({ json: { results: saved ? [saved] : [] } });
      }
      saves += 1;
      const submitted = route.request().postDataJSON();
      expect(submitted).toEqual({
        dni: '12345678', nombres: 'Ana', apellidos: 'Pérez',
        fecha_emision: '2024-03-12', codigo_ubigeo: '010101001',
      });
      if (saves === 1) return route.fulfill({ status: 500, json: { detail: 'Error de prueba al guardar.' } });
      saved = { ...submitted, id: 1, estado: 'PENDIENTE', coincide: null };
      return route.fulfill({ status: 201, json: saved });
    });
    await page.route('**/api/kyc/dni', route => route.fulfill({
      json: { dni: '12345678', nombres: 'Ana', apellidos: 'Pérez', proveedor: 'API Perú' },
    }));
    await page.route('**/api/kyc/verificaciones/1/consultar', route => route.fulfill({
      json: { estado: 'VERIFICADO', coincide: true, fechaConsulta: '2026-11-28T15:00:00Z', referencia: 'prueba' },
    }));
    await login(page, 'ADOPTANTE');
    await adoptionStep(page, 'Verificación de identidad');
    const dni = page.getByLabel('Número de DNI');
    const nombres = page.getByLabel('Nombres como aparecen en el DNI');
    const apellidos = page.getByLabel('Apellidos como aparecen en el DNI');
    const fecha = page.getByLabel('Fecha de emisión');
    const ubigeo = page.getByLabel('Código de ubigeo');
    const guardar = page.getByRole('button', { name: 'Guardar datos' });
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    await expect(page.getByText('Fotos del DNI', { exact: true })).toHaveCount(0);
    await dni.fill('12345678');
    await expect(nombres).toHaveValue('Ana');
    await expect(apellidos).toHaveValue('Pérez');
    await expect(page.getByText(/Datos completados desde|API Perú contrasta/)).toHaveCount(0);
    await dni.press('Tab');
    await expect(nombres).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(apellidos).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(fecha).toBeFocused();
    await guardar.click();
    await expect(page.getByText('Ingresa una fecha de emisión válida.', { exact: true })).toBeVisible();
    await expect(fecha).toBeFocused();
    expect(saves).toBe(0);
    await fecha.fill('2024-03-12');
    await ubigeo.fill('010101001');
    await fits(page);
    await page.locator('.identity-verification').screenshot({ path: testInfo.outputPath('verificacion-identidad.png') });
    await guardar.click();
    await expect(page.getByText('Error de prueba al guardar.')).toBeVisible();
    await expect(guideCelebration(page)).toHaveCount(0);
    await expect(ubigeo).toHaveValue('010101001');
    await guardar.click();
    const celebration = guideCelebration(page);
    await expect(page.locator('.adoption-guide__panel-badge')).toHaveText('Datos guardados');
    await expect(celebration).toHaveCount(0);
    await page.reload();
    await expect(fecha).toHaveValue('2024-03-12');
    await expect(ubigeo).toHaveValue('010101001');
    await expect(page.locator('.adoption-guide--task')
      .getByText('Datos guardados', { exact: true })).toBeVisible();
    await expect(celebration).toHaveCount(0);
    await page.getByRole('button', { name: 'Actualizar datos' }).click();
    const comprobar = page.getByRole('button', { name: 'Comprobar nombres y DNI' });
    await ubigeo.fill('010101');
    await expect(comprobar).toBeDisabled();
    await ubigeo.fill('010101001');
    await comprobar.click();
    await expect(celebration).toContainText('Completaste «Verificación de identidad».');
    await expect(page.getByRole('list', { name: 'Pasos de la guía' })
      .getByRole('link', { name: /Verificación de identidad Completado/ })).toBeVisible();
  });
}

for (const size of [sizes[0], sizes[2]]) {
  test(`guía de adopción en ${size.name}: mapa, progreso y salto`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await mockApis(page, 'ADOPTANTE', false, true);
    let retry = false;
    await page.route('**/api/acceso/guia-adopcion/', route => {
      if (route.request().method() !== 'PUT' || retry) return route.fallback();
      retry = true;
      return route.fulfill({ status: 503, json: { detail: 'Error al guardar el paso.' } });
    });
    await login(page, 'ADOPTANTE');
    if (size.width < 1180) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
    await adopterNav(page).getByRole('link', { name: 'Mi perfil', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Guía de adopción' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Pasos de la guía' }).getByRole('link')).toHaveCount(6);
    await expect(page.getByText('1 de 6 pasos completados')).toBeVisible();
    await expect(page.locator(size.width <= 760 ? '.adoption-guide__preview' : '.adoption-guide__map'))
      .toHaveCSS('background-image', /sendero\.webp/);
    await fits(page);
    await page.screenshot({ path: testInfo.outputPath('guia-de-adopcion.png'), fullPage: true });

    await adoptionStep(page, 'Autorizaciones');
    const permissions = page.locator('.adoption-guide--task');
    const confirm = permissions.getByRole('button', { name: 'Confirmar mis permisos' });
    await expect(permissions.getByRole('button', { name: 'Volver a la guía' })).toBeFocused();
    await confirm.click();
    await expect(permissions.getByText('Error al guardar el paso.')).toBeVisible();
    await expect(permissions.locator('.adoption-guide__panel-badge')).toHaveText('Pendiente · Opcional');
    await expect(guideCelebration(page)).toHaveCount(0);
    await page.evaluate(() => {
      document.body.dataset.guideJumps = '0';
      document.addEventListener('animationstart', event => {
        if (event.animationName === 'petly-guide-hop' && event.target.closest('.adoption-guide__map')) {
          document.body.dataset.guideJumps = String(Number(document.body.dataset.guideJumps) + 1);
        }
      });
    });
    await confirm.click();
    const completion = guideCelebration(page);
    await expect(completion).toHaveText('Completaste «Autorizaciones».');
    await expect(page.locator('body')).toHaveAttribute('data-guide-jumps', '1');
    await expect(page.locator('.adoption-guide--task')).toHaveCount(0);
    await adoptionStep(page, 'Disponibilidad');
    const availability = page.locator('.adoption-guide--task');
    await expect(availability.getByRole('heading', { name: 'Disponibilidad semanal' })).toBeVisible();
    await availability.getByRole('button', { name: 'Volver a la guía' }).click();
    await expect(page.getByRole('link', { name: /Disponibilidad Pendiente/ })).toBeFocused();
    await expect(page.getByText('2 de 6 pasos completados')).toBeVisible();
    await page.reload();
    await expect(page.getByText('2 de 6 pasos completados')).toBeVisible();
    await expect(page.locator('.is-jumping')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await adoptionStep(page, 'Notificaciones');
    const notifications = page.locator('.adoption-guide--task');
    await notifications.getByLabel('Correo electrónico').uncheck();
    page.once('dialog', dialog => dialog.dismiss());
    await notifications.getByRole('button', { name: 'Volver a la guía' }).click();
    await expect(notifications.getByLabel('Correo electrónico')).not.toBeChecked();
    await expect(page.locator('.adoption-guide__map')).toHaveCount(0);
    await notifications.getByRole('button', { name: 'Guardar preferencias' }).click();
    await expect(completion).toContainText('Completaste «Notificaciones».');
    await expect(page.locator('.is-jumping').first()).toHaveCSS('animation-name', 'none');
    await page.reload();
    await expect(page.getByText('3 de 6 pasos completados')).toBeVisible();

    await adoptionStep(page, 'Privacidad y datos');
    const privacy = page.locator('.adoption-guide--task');
    await privacy.getByRole('button', { name: 'Confirmar que revisé mis opciones' }).click();
    await expect(completion).toContainText('Completaste «Privacidad y datos».');
    await expect(page.getByText('4 de 6 pasos completados')).toBeVisible();

    await page.goto('/adoptante/verificacion-identidad');
    await expect(page).toHaveURL('/adoptante/mi-perfil/verificacion-identidad');
    await expect(page.locator('.adoption-guide--task')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('panel-de-identidad.png'), fullPage: true });
  });
}

for (const size of [sizes[0], sizes[2]]) {
  test(`privacidad en ${size.name}: solo ofrece descargar PDF`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockApis(page, 'ADOPTANTE', false, true);
    let intentos = 0;
    await page.route('**/api/privacidad/exportacion/pdf', route => {
      expect(route.request().method()).toBe('POST');
      expect(route.request().headers().authorization).toBe('Bearer token-ui-test');
      expect(route.request().postDataJSON().operacionId).toMatch(/^[0-9a-f-]{36}$/);
      if (++intentos === 1) return route.fulfill({ status: 502, json: { message: 'No se pudo preparar el archivo.' } });
      return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF\n' });
    });
    await login(page, 'ADOPTANTE');
    await adoptionStep(page, 'Privacidad y datos');
    await fits(page);
    const exportacion = page.getByRole('region', { name: 'Descargar mis datos' });
    await expect(exportacion.getByRole('button')).toHaveText(['Descargar PDF']);
    await expect(exportacion.getByText(/JSON/i)).toHaveCount(0);
    const pdfButton = page.getByRole('button', { name: 'Descargar PDF' });
    await pdfButton.press('Enter');
    await expect(page.getByText('No se pudo preparar el archivo.')).toBeVisible();
    const [pdf] = await Promise.all([page.waitForEvent('download'), pdfButton.click()]);
    expect(pdf.suggestedFilename()).toMatch(/^petly-datos-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(await pdf.failure()).toBeNull();
  });
}

test('guía de adopción: sigue el orden del mapa con pasos ya completados', async ({ page }) => {
  await mockApis(page, 'ADOPTANTE', false, true);
  let autorizacionesConfirmadas = true;
  await page.route('**/api/acceso/guia-adopcion/', route => {
    if (route.request().method() === 'PUT') autorizacionesConfirmadas = true;
    return route.fulfill({ json: { confirmados: autorizacionesConfirmadas ? ['autorizaciones'] : [] } });
  });
  const identity = {
    id: 1, dni: '12345678', nombres: 'Ana', apellidos: 'Pérez', estado: 'PENDIENTE',
    fecha_emision: '2024-03-12', codigo_ubigeo: '010101',
  };
  await page.route('**/api/acceso/verificaciones-kyc/', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 201, json: identity })
    : route.fulfill({ json: { results: [identity] } }));
  await page.route('**/api/perfil/disponibilidad', route => route.fulfill({
    json: [{ id: 1, diaSemana: 'Lunes', horaInicio: '09:00', horaFin: '10:00', descripcion: '' }],
  }));

  await login(page, 'ADOPTANTE');
  await adoptionStep(page, 'Verificación de identidad');
  await expect(page.locator('.adoption-guide__panel-badge')).toHaveText('Datos guardados');
  await page.getByRole('button', { name: 'Volver a la guía' }).click();
  await expect(page.getByRole('link', { name: 'Continuar mi perfil' }))
    .toHaveAttribute('href', '/adoptante/mi-perfil/verificacion-identidad');

  autorizacionesConfirmadas = false;
  await page.goto('/adoptante/mi-perfil/autorizaciones');
  await page.getByRole('button', { name: 'Confirmar mis permisos' }).click();
  await expect(guideCelebration(page)).toHaveText('Completaste «Autorizaciones».');
  await expect(page.getByRole('link', { name: 'Continuar mi perfil' }))
    .toHaveAttribute('href', '/adoptante/mi-perfil/verificacion-identidad');
});

test('guía de adopción completa: la última estación invita a explorar mascotas', async ({ page }) => {
  await mockApis(page, 'ADOPTANTE', false, true);
  await page.route('**/api/acceso/verificaciones-kyc/', route => route.fulfill({
    json: { results: [{ estado: 'VERIFICADO' }] },
  }));
  await page.route('**/api/perfil/disponibilidad', route => route.fulfill({ json: [{ diaSemana: 'Lunes' }] }));
  await page.route('**/api/notificaciones/preferencias', route => route.fulfill({
    json: { email: false, whatsapp: false, push: false, configuradas: true },
  }));
  await page.route('**/api/acceso/guia-adopcion/', route => {
    const confirmados = ['autorizaciones'];
    if (route.request().method() === 'PUT') confirmados.push('privacidad');
    return route.fulfill({ json: { confirmados } });
  });
  await login(page, 'ADOPTANTE');
  await adoptionStep(page, 'Privacidad y datos');
  await expect(page.getByText('5 de 6 pasos completados', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Confirmar que revisé mis opciones' }).click();
  await expect(guideCelebration(page)).toHaveText('¡Completaste la guía!');
  await expect(page.getByText('6 de 6 pasos completados', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continuar mi perfil' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Explorar mascotas', exact: true }).last().click();
  await expect(page).toHaveURL('/adoptante/catalogo');
});

for (const size of [sizes[0], sizes[2]]) {
  test(`menú del adoptante en ${size.name}: Mi perfil unificado y pestaña activa`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { unknown } = await mockApis(page, 'ADOPTANTE', false, true);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await login(page, 'ADOPTANTE');
    const mobile = size.width < 1180;
    const nav = adopterNav(page);
    const header = page.getByRole('banner');
    const toggle = header.getByRole('button', { name: 'Abrir menú de navegación' });
    const active = nav.locator('[aria-current="page"]');
    const main = page.locator('#contenido-principal');
    const avisos = header.getByRole('button', { name: 'Avisos' });
    const account = header.getByRole('button', { name: 'Abrir menú de usuario' });
    const openMenu = async () => {
      if (mobile) await toggle.click();
      await expect(nav).toBeVisible();
    };
    const closeMenu = async () => {
      if (!mobile) return;
      await page.keyboard.press('Escape');
      await expect(nav).toBeHidden();
      await expect(toggle).toBeFocused();
    };

    await expect(main.locator('.adoptante-hero')).toBeVisible();
    for (const species of ['gatos', 'perros']) {
      await expect(main.getByRole('region', { name: `Resultados de ${species}` })).toHaveAttribute('aria-busy', 'false');
    }
    await expect(main.locator('.adoptante-hero__accesos a')).toHaveCount(3);
    await expect(header.getByRole('navigation', { name: 'Navegación principal' })).toHaveCount(0);
    await expect(avisos).toBeVisible();
    await expect(account).toBeVisible();
    for (const button of [avisos, account]) {
      const box = await button.boundingBox();
      expect(box.y).toBeLessThan(40);
      expect(box.x).toBeGreaterThan(size.width * 0.65);
    }
    if (mobile) await expect(nav).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath(`adoptante-${size.name}.png`) });
    await openMenu();
    const [explorar, ...destinos] = adopterDestinations.map(([label]) => label);
    await expect(nav.locator('a > span:first-of-type')).toHaveText([explorar, 'Ver perfil público del albergue', ...destinos]);
    await expect(nav.getByRole('group', { name: 'Mi adopción' }).getByRole('link')).toHaveCount(7);
    await expect(nav.getByRole('group', { name: 'Mi perfil' }).getByRole('link')).toHaveCount(1);
    const menuSurface = mobile ? nav : header;
    const focusColor = mobile ? 'rgb(15, 81, 50)' : 'rgb(22, 102, 83)';
    if (mobile) {
      await expect(menuSurface).toHaveCSS('background-color', 'rgb(15, 81, 50)');
      await expect(active).toHaveCSS('background-color', 'rgb(223, 240, 229)');
      await expect(active).toHaveCSS('color', 'rgb(15, 81, 50)');
      await expect(active.locator('svg')).toHaveCSS('stroke', 'rgb(15, 81, 50)');
      await expect(active).toHaveCSS('font-weight', '600');
      await expect(active).toHaveCSS('border-top-right-radius', '0px');
      await expect(active).toHaveCSS('border-bottom-right-radius', '0px');
      await expect(active).toHaveCSS('border-top-left-radius', '9999px');
      const idle = nav.getByRole('link', { name: 'Mis solicitudes', exact: true });
      await expect(idle).toHaveCSS('color', 'rgb(244, 250, 246)');
      await expect(idle.locator('svg')).toHaveCSS('stroke', 'rgb(244, 250, 246)');
      for (const [pseudo, origin] of [['before', '0% 0%'], ['after', '0% 100%']]) {
        await expect(active).toHaveCSS('width', '20px', { pseudo });
        await expect(active).toHaveCSS('height', '20px', { pseudo });
        await expect(active).toHaveCSS('right', '0px', { pseudo });
        await expect(active).toHaveCSS('background-image', new RegExp(`^radial-gradient\\(circle at ${origin}.*rgb\\(223, 240, 229\\)`), { pseudo });
      }
      const rowHeight = await active.evaluate(row => getComputedStyle(row).height);
      await expect(active).toHaveCSS('bottom', rowHeight, { pseudo: 'before' });
      await expect(active).toHaveCSS('top', rowHeight, { pseudo: 'after' });
    } else {
      await expect(menuSurface).toHaveCSS('background-color', 'rgb(247, 251, 249)');
      await expect(active).toHaveCSS('background-color', 'rgb(201, 238, 223)');
      await expect(active).toHaveCSS('color', focusColor);
      await expect(active.locator('svg')).toHaveCSS('stroke', focusColor);
      await expect(active).toHaveCSS('font-weight', '800');
      await expect(active).toHaveCSS('border-top-right-radius', '999px');
      await expect(active).toHaveCSS('content', 'none', { pseudo: 'before' });
      const idle = nav.getByRole('link', { name: 'Mis solicitudes', exact: true });
      await expect(idle).toHaveCSS('color', 'rgb(24, 58, 48)');
      await expect(idle.locator('svg')).toHaveCSS('stroke', focusColor);
    }
    const drawerRadius = mobile
      ? parseFloat(await nav.evaluate(menu => getComputedStyle(menu).borderTopRightRadius))
      : 0;
    if (mobile) {
      await page.screenshot({ path: testInfo.outputPath('adoptante-movil-menu.png') });
      await closeMenu();
    }

    for (const [label, slug, heading] of adopterDestinations) {
      await openMenu();
      await nav.getByRole('link', { name: label, exact: true }).click();
      await expect(page).toHaveURL(`/adoptante/${slug}`);
      await expect(main.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
      if (mobile) {
        await expect(nav).toBeHidden();
        await expect(main).toBeFocused();
        await openMenu();
      }
      await expect(active).toHaveCount(1);
      await expect(active).toHaveAccessibleName(label);
      const [activeBox, menuBox] = await Promise.all([active.boundingBox(), menuSurface.boundingBox()]);
      if (mobile) {
        expect(Math.abs(activeBox.x + activeBox.width - menuBox.x - menuBox.width)).toBeLessThan(0.5);
        expect(activeBox.y - 20).toBeGreaterThanOrEqual(menuBox.y + drawerRadius - 0.5);
        expect(activeBox.y + activeBox.height + 20).toBeLessThanOrEqual(menuBox.y + menuBox.height - drawerRadius + 0.5);
      } else {
        expect(activeBox.x).toBeGreaterThanOrEqual(menuBox.x);
        expect(activeBox.x + activeBox.width).toBeLessThanOrEqual(menuBox.x + menuBox.width);
      }
      await fits(page);
      await closeMenu();
    }

    for (const [path, slug, title] of [
      ['/adoptante', 'catalogo', /Un hogar cambia su mundo/],
      ['/adoptante/catalogo/1', 'catalogo', 'Luna'],
      ['/adoptante/catalogo/1/solicitud', 'catalogo', 'Formulario de adopción'],
      ['/adoptante/solicitudes/1', 'solicitudes', 'Seguimiento de solicitud'],
      ['/adoptante/mensajes/1?solicitud=1', 'mensajes', 'Refugio Esperanza · Luna · Solicitud #1'],
    ]) {
      await page.goto(path);
      await expect(main.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await openMenu();
      await expect(active).toHaveAttribute('href', `/adoptante/${slug}`);
      await closeMenu();
    }

    if (mobile) {
      await toggle.press('ArrowDown');
    } else {
      await nav.getByRole('link', { name: 'Mis solicitudes' }).focus();
      await page.keyboard.press('Tab');
    }
    await expect(active).toBeFocused();
    await expect(active).toHaveCSS('outline-style', 'solid');
    await expect(active).toHaveCSS('outline-color', focusColor);
    await closeMenu();
    await avisos.click();
    await expect(header.getByText('Avisos de adopción', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(avisos).toBeFocused();
    await account.click();
    await expect(header.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(account).toBeFocused();
    expect(errors).toEqual([]);
    expect(unknown).toEqual([]);
  });
}

test('Perfil del albergue previsualiza un borrador y publica la foto al guardar', async ({ page }, testInfo) => {
  await page.setViewportSize(sizes[0]);
  await mockApis(page, 'ALBERGUE', false, true);
  const png = await readFile('public/images/carruseles/imagen_4.png');
  let publicado = { ...initialShelter };
  let guardados = 0;
  const fotoPublicada = '/api/albergues/1/foto-perfil/?v=1';
  await page.route('**/api/albergues/mi-perfil/', route => route.fulfill({ json: publicado }));
  await page.route('**/api/albergues/1/publico/', route => route.fulfill({ json: {
    id: publicado.id, nombre: publicado.nombre, descripcion: publicado.descripcion,
    direccion: publicado.direccion, telefono: publicado.telefono, email: publicado.email,
    sitio_web: publicado.sitio_web, horario_atencion: publicado.horario_atencion,
    foto_perfil_url: publicado.foto_perfil_url,
  } }));
  await page.route('**/api/albergues/1/foto-perfil/?*', route => route.fulfill({ body: png, contentType: 'image/png' }));
  await page.route('**/api/albergues/1/', async route => {
    const request = route.request();
    expect(request.method()).toBe('PATCH');
    const datos = await new Response(request.postDataBuffer(), {
      headers: { 'Content-Type': request.headers()['content-type'] },
    }).formData();
    expect(datos.get('foto_perfil').name).toBe('albergue.png');
    expect(Buffer.from(await datos.get('foto_perfil').arrayBuffer())).toEqual(png);
    guardados++;
    publicado = { ...publicado, descripcion: datos.get('descripcion'), foto_perfil_url: fotoPublicada };
    return route.fulfill({ json: publicado });
  });

  await login(page, 'ALBERGUE');
  await shelterLink(page, 'Perfil del albergue');
  const editor = page.getByRole('region', { name: 'Editar perfil' });
  const resenas = page.getByRole('region', { name: `Reseñas de ${initialShelter.nombre}` });
  await expect(resenas.getByText('Todavía no hay reseñas para este albergue.')).toBeVisible();
  const botonVista = page.getByRole('button', { name: 'Ver perfil público' });
  const archivo = editor.getByLabel('Subir foto del albergue');
  const texto = 'Un espacio seguro para conocer a tu futuro compañero.';
  await editor.getByLabel('Descripción', { exact: true }).fill(texto);
  await archivo.setInputFiles({ name: 'invalida.txt', mimeType: 'text/plain', buffer: Buffer.from('texto') });
  await expect(archivo).toHaveAccessibleDescription(/Selecciona una foto JPEG o PNG/);
  await archivo.setInputFiles({ name: 'albergue.png', mimeType: 'image/png', buffer: png });
  await expect(editor.getByRole('img', { name: 'Foto seleccionada' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('perfil-unificado-escritorio.png'), fullPage: true });

  await botonVista.press('Enter');
  await expect(page).toHaveURL('/albergue/perfil?vista=publica');
  const nombre = page.getByRole('heading', { name: initialShelter.nombre, exact: true });
  await expect(nombre).toBeFocused();
  await expect(page.getByText(texto, { exact: true })).toBeVisible();
  const foto = page.getByRole('img', { name: `Foto de ${initialShelter.nombre}` });
  await expect(foto).toHaveAttribute('src', /^blob:/);
  await expect(editor).toBeHidden();
  expect(publicado.descripcion).toBe(initialShelter.descripcion);
  expect(guardados).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('perfil-vista-previa.png'), fullPage: true });

  await page.goBack();
  await expect(botonVista).toBeFocused();
  await expect(editor.getByLabel('Descripción', { exact: true })).toHaveValue(texto);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(sizes[2]);
  await botonVista.press('Enter');
  await expect(page.locator('.shelter-profile__hero')).toHaveCSS('animation-name', 'none');
  await fits(page);
  await page.getByRole('button', { name: 'Volver a editar' }).press('Enter');
  await expect(botonVista).toBeFocused();
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('perfil-unificado-movil.png'), fullPage: true });
  await editor.getByRole('button', { name: 'Guardar perfil' }).press('Enter');
  await expect(page.getByText('Información del albergue guardada.')).toBeVisible();
  expect(guardados).toBe(1);
  await page.reload();
  await expect(foto).toHaveAttribute('src', new RegExp('foto-perfil'));
  await page.goto('/albergues/1');
  await expect(page.getByText(texto, { exact: true })).toBeVisible();
  await expect(foto).toHaveAttribute('src', new RegExp('foto-perfil'));
  await expect(resenas).toBeVisible();
  await expect(editor).toHaveCount(0);
});

const publicSidebarCases = [
  ['ALBERGUE', 'Navegación del albergue', 'Mascotas registradas', '/albergue/mascotas'],
  ['ADOPTANTE', 'Navegación del adoptante', 'Explorar mascotas', '/adoptante/catalogo'],
  ['ADMIN', 'Navegación de administración', 'Albergues y responsables', '/administracion/albergues'],
  [null, 'Navegación pública', 'Adopta', '/acceso'],
];

for (const size of [sizes[0], sizes[2]]) {
  for (const [role, label, destination, path] of publicSidebarCases) {
    test(`navegación lateral en páginas públicas · ${role ?? 'visitante'} · ${size.name}`, async ({ page }) => {
      await page.setViewportSize(size);
      await mockApis(page, role ?? 'ADOPTANTE', false, true);
      const paged = { results: [], count: 0, next: null, previous: null };
      await page.route('**/api/albergues/1/publico/', route => route.fulfill({ json: initialShelter }));
      await page.route('**/api/albergues/1/resenas', route => route.fulfill({
        json: { albergue_id: 1, promedio: 0, total: 0, resenas: [] },
      }));
      await page.route('**/api/contratos/casos-exito/destacados/**', route => route.fulfill({ json: paged }));

      let releaseSession;
      const loading = new Promise(resolve => { releaseSession = resolve; });
      await page.route('**/api/auth/refresh', async route => {
        await loading;
        if (!role) return route.fulfill({ status: 401, json: {} });
        return route.fulfill({ json: { token: 'token-ui-test', expiresIn: 3600,
          user: { id: '7', correo: `${role.toLowerCase()}@example.test`, rol: role } } });
      });

      const nav = page.getByRole('navigation', { name: label });
      const toggle = page.getByRole('button', { name: 'Abrir menú de navegación' });
      const mobile = size.width < 1180;
      const openSidebar = async () => {
        if (mobile) await toggle.click();
        await expect(nav).toBeVisible();
        await expect(nav.getByRole('link', { name: destination, exact: true })).toHaveAttribute('href', path);
      };
      const assertGlobalHeader = async () => {
        await expect(page.locator('.public-header, .workspace-nav')).toHaveCount(0);
        const account = page.getByRole('button', { name: 'Abrir menú de usuario' });
        if (role) await expect(account).toBeVisible();
        else await expect(account).toHaveCount(0);
      };

      try {
        await page.goto('/albergues/1');
        await expect(page.getByText('Recuperando sesión…')).toBeVisible();
        await expect(page.locator('.public-header, .workspace-nav, .shelter-sidebar')).toHaveCount(0);
      } finally {
        releaseSession();
      }
      await expect(page.getByRole('heading', { name: initialShelter.nombre, exact: true })).toBeVisible();
      await assertGlobalHeader();
      await openSidebar();
      if (mobile) {
        await page.keyboard.press('Escape');
        await expect(toggle).toBeFocused();
        await expect(nav).toBeHidden();
      }

      for (const publicPath of role ? ['/historias-exito'] : ['/registro', '/recuperacion', '/cuenta-eliminada', '/historias-exito']) {
        await page.goto(publicPath);
        await assertGlobalHeader();
        await openSidebar();
      }
      await expect(page.getByRole('heading', { name: 'Una adopción, una nueva historia' })).toBeVisible();
      if (!role) {
        await expect(nav.getByRole('link', { name: 'Historias de adopción' })).toHaveAttribute('aria-current', 'page');
      }
      await nav.getByRole('link', { name: destination, exact: true }).click();
      await expect(page).toHaveURL(path);
      if (mobile) await expect(nav).toBeHidden();
    });
  }
}

test('el albergue publica y gestiona tarjetas y el adoptante abre el aviso del evento', async ({ page, browser }, testInfo) => {
  await page.setViewportSize(sizes[0]);
  await mockApis(page, 'ALBERGUE', false, true);
  const eventoAnterior = {
    id: 1, titulo: 'Encuentro anterior', descripcion: 'Una jornada de la comunidad.',
    inicio: '2026-11-15T15:00:00Z', fin: '2026-11-15T18:00:00Z', ubicacion: 'Lima',
    contacto_publico: 'refugio@example.test', cancelado: false, albergue_nombre: initialShelter.nombre,
  };
  const datos = {
    titulo: 'Jornada Huellas Verdes', descripcion: 'Conoce a los perros y gatos del refugio.',
    inicio: '2099-12-03T11:00:00-05:00', fin: '2099-12-03T14:00:00-05:00',
    ubicacion: 'Parque de la Familia, San Juan de Miraflores, Lima', contacto_publico: 'eventos@example.test',
  };
  const eventos = [eventoAnterior];
  let publicaciones = 0;
  let liberarError;
  const respuestaFallida = new Promise(resolve => { liberarError = resolve; });
  await page.route('**/api/eventos/**', async route => {
    const request = route.request();
    if (request.method() === 'POST') {
      publicaciones++;
      expect(request.postDataJSON()).toEqual(datos);
      if (publicaciones === 1) {
        await respuestaFallida;
        return route.fulfill({ status: 503, json: { detail: 'Intenta de nuevo en unos minutos.' } });
      }
      eventos.push({ ...datos, id: 2, albergue_nombre: initialShelter.nombre, cancelado: false });
      return route.fulfill({ status: 201, json: eventos[1] });
    }
    if (request.method() === 'PATCH') {
      const cambios = request.postDataJSON();
      expect(cambios).not.toHaveProperty('inicio');
      Object.assign(eventos[1], cambios);
      return route.fulfill({ json: eventos[1] });
    }
    return route.fulfill({ json: { results: eventos, next: null } });
  });
  await login(page, 'ALBERGUE');
  await shelterNav(page).getByRole('link', { name: 'Eventos de adopción' }).click();
  const form = page.getByRole('form', { name: 'Publicar evento' });
  const titulo = form.getByLabel('Título del evento');
  const fin = form.getByLabel('Fin del evento');
  const guardar = form.getByRole('button', { name: 'Publicar evento' });
  await titulo.fill(datos.titulo);
  await titulo.press('Tab');
  await expect(form.getByLabel('Descripción del evento')).toBeFocused();
  await form.getByLabel('Descripción del evento').fill(datos.descripcion);
  await form.getByLabel('Inicio del evento').fill('2099-12-03T11:00');
  await fin.fill('2099-12-03T10:00');
  await form.getByLabel('Ubicación del evento').fill(datos.ubicacion);
  await form.getByLabel('Contacto público del evento').fill(datos.contacto_publico);
  await guardar.click();
  await expect(fin).toHaveAccessibleDescription('El fin debe ser posterior al inicio.');
  expect(publicaciones).toBe(0);

  await fin.fill('2099-12-03T14:00');
  await guardar.dblclick();
  await expect(form.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
  liberarError();
  await expect(page.getByRole('alert')).toContainText('Intenta de nuevo en unos minutos.');
  expect(publicaciones).toBe(1);
  await expect(titulo).toHaveValue(datos.titulo);
  await guardar.click();
  await expect(page.getByText('Evento publicado. Los adoptantes recibirán un aviso en Petly.')).toBeVisible();
  const tarjeta = page.getByRole('article', { name: datos.titulo });
  const anterior = page.getByRole('article', { name: eventoAnterior.titulo });
  await expect(tarjeta.getByText('Programado')).toBeVisible();
  await expect(tarjeta.getByText(datos.ubicacion)).toBeVisible();
  await expect(anterior.getByText('Finalizado')).toBeVisible();
  const [primera, segunda] = await Promise.all([anterior.boundingBox(), tarjeta.boundingBox()]);
  expect(primera.y).toBe(segunda.y);
  await page.screenshot({ path: testInfo.outputPath('eventos-escritorio.png'), fullPage: true });

  await page.setViewportSize(sizes[2]);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(sizes[2].width);
  expect((await tarjeta.boundingBox()).y).toBeGreaterThan((await anterior.boundingBox()).y);
  await page.screenshot({ path: testInfo.outputPath('eventos-movil.png'), fullPage: true });
  await tarjeta.getByRole('button', { name: 'Editar evento' }).click();
  const tituloEditado = page.getByRole('form', { name: 'Editar evento' }).getByLabel('Título del evento');
  await expect(tituloEditado).toBeFocused();
  await expect(tituloEditado).toHaveValue(datos.titulo);
  const actualizado = 'Jornada Vecinal Huellas Verdes';
  await tituloEditado.fill(actualizado);
  await page.getByRole('button', { name: 'Guardar evento' }).click();
  const editado = page.getByRole('article', { name: actualizado });
  await expect(editado).toBeVisible();

  const adoptante = await browser.newPage();
  await mockApis(adoptante, 'ADOPTANTE', false, true);
  let leido = null;
  await adoptante.route('**/api/eventos/**', route => route.fulfill({ json: { results: eventos, next: null } }));
  await adoptante.route('**/api/acceso/notificaciones/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/eventos/')) return route.fulfill({ status: 204 });
    const aviso = {
      id: 42, evento_adopcion_id: 2, tipo: 'NUEVO_EVENTO_ADOPCION',
      titulo: 'Nuevo evento de adopción', mensaje: actualizado, albergue_nombre: initialShelter.nombre,
      ocurrido_en: '2026-11-26T12:00:00Z', mascota_id: null, solicitud_id: null,
    };
    if (path.endsWith('/42/leer/')) {
      leido = '2026-11-26T12:10:00Z';
      return route.fulfill({ json: { ...aviso, leido_en: leido } });
    }
    return route.fulfill({ json: { results: [{ ...aviso, leido_en: leido }], no_leidas: leido ? 0 : 1 } });
  });
  await login(adoptante, 'ADOPTANTE');
  await adoptante.getByRole('button', { name: 'Avisos, 1 sin leer', exact: true }).click();
  const aviso = adoptante.getByRole('button', { name: /Nuevo evento de adopción.*Jornada Vecinal/ });
  await expect(aviso).toContainText('Ver evento');
  await aviso.click();
  await expect(adoptante).toHaveURL('/adoptante/eventos#evento-2');
  await expect(adoptante.getByRole('article', { name: actualizado })).toBeFocused();
  await expect(adoptante.getByRole('button', { name: 'Avisos', exact: true })).toBeVisible();

  page.once('dialog', dialog => dialog.accept());
  await editado.getByRole('button', { name: 'Cancelar evento' }).click();
  await expect(editado.getByText('Cancelado')).toBeVisible();
  await expect(editado.getByRole('button')).toHaveCount(0);
  await adoptante.reload({ waitUntil: 'domcontentloaded' });
  await expect(adoptante.getByRole('button', { name: /^Finalizados/ })).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 });
  await expect(adoptante.getByRole('article', { name: actualizado })).toBeFocused();
  await adoptante.close();
});

test('Preparar Publicaciones aprueba una idea con horario de Lima y abre el aviso del resultado', async ({ page }) => {
  await page.setViewportSize(sizes[0]);
  await mockApis(page, 'ALBERGUE', false, true);
  const idea = {
    id: 7, categoria: 'EDUCATIVA', titulo: 'Prepara la llegada de tu gato',
    texto_redes: 'Ofrece agua y un refugio tranquilo.', llamada_accion: 'Conoce más en Petly',
    necesario_para: '2099-03-01T16:00:00-05:00',
  };
  let creada = false, aprobada = false, lista = false, leida = false;
  const pedido = {
    id: 43, publicacion: true, tipo: 'CAMPANA', mascota: null, evento: null,
    datos_afiche: { campana: { titulo: 'Tres cosas antes de adoptar un gato', categoria: 'EDUCATIVA' } },
    necesario_para: '2099-03-01T18:30:00-05:00', generar_desde: '2099-03-01T18:28:00-05:00',
    creado_en: '2026-11-29T08:00:00Z', intentos: 1, atrasada: false, desactualizada: false,
    texto_publicacion: { ...idea, titulo: 'Tres cosas antes de adoptar un gato' },
  };
  await page.route('**/api/mascotas/publicaciones/**', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname.endsWith('/ideas/')) {
      if (request.method() === 'POST') {
        expect(request.postDataJSON()).toEqual({
          categoria: 'EDUCATIVA', tema: 'Tres cosas que debes saber antes de adoptar un gato',
        });
        creada = true;
        return route.fulfill({ status: 201, json: idea });
      }
      return route.fulfill({ json: { results: creada && !aprobada ? [idea] : [], next: null } });
    }
    if (url.pathname.endsWith('/aprobar/')) {
      expect(request.postDataJSON()).toEqual({
        titulo: pedido.texto_publicacion.titulo, texto_redes: idea.texto_redes,
        llamada_accion: idea.llamada_accion, necesario_para: '2099-03-01T18:30:00-05:00',
      });
      aprobada = true;
      return route.fulfill({ status: 201, json: { ...pedido, estado: 'PENDIENTE' } });
    }
    return route.fulfill({ json: { results: [], next: null } });
  });
  await page.route('**/api/mascotas/afiches/43/', route => route.fulfill({
    json: { ...pedido, estado: lista ? 'COMPLETADO' : 'PENDIENTE',
      completado_en: lista ? '2099-03-01T18:29:20-05:00' : null,
      png_url: lista ? '/api/mascotas/afiches/43/png/' : null },
  }));
  await page.route('**/api/mascotas/afiches/43/png/', route => route.fulfill({ path: 'public/images/carruseles/imagen_4.png' }));
  await page.route('**/api/acceso/notificaciones/**', route => {
    const path = new URL(route.request().url()).pathname;
    const aviso = { id: 46, tipo: 'PUBLICACION_LISTA', publicacion_afiche_id: 43, titulo: 'Publicación lista',
      mensaje: pedido.texto_publicacion.titulo, ocurrido_en: '2026-11-29T08:30:00Z', leido_en: leida ? '2026-11-29T08:30:10Z' : null };
    if (path.endsWith('/46/leer/')) {
      leida = true;
      return route.fulfill({ json: aviso });
    }
    return route.fulfill({ json: { results: lista ? [aviso] : [], no_leidas: lista && !leida ? 1 : 0 } });
  });
  await login(page, 'ALBERGUE');
  await shelterNav(page).getByRole('link', { name: 'Preparar Publicaciones' }).click();
  await expect(page.getByRole('heading', { name: 'Preparar Publicaciones', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Asistente de marketing' }).click();
  await page.getByLabel('Tema (opcional)').fill('Tres cosas que debes saber antes de adoptar un gato');
  await page.getByRole('button', { name: 'Sugerir idea' }).click();
  const titulo = page.getByLabel('Título del post');
  await expect(titulo).toHaveValue(idea.titulo);
  await titulo.fill(pedido.texto_publicacion.titulo);
  await page.getByLabel('Necesario para (hora de Lima)').fill('2099-03-01T18:30');
  await page.getByRole('button', { name: 'Aprobar y programar' }).click();
  await expect(page).toHaveURL('/albergue/publicaciones?pedido=43');
  await expect(page.getByText(/Necesario para/)).toBeVisible();
  await expect(page.getByText(/Inicio previsto/)).toBeVisible();

  lista = true;
  await page.getByRole('button', { name: /^Avisos/ }).click();
  await page.getByRole('button', { name: /Publicación lista.*Ver publicación/ }).click();
  await expect(page).toHaveURL('/albergue/publicaciones?pedido=43');
  await expect(page.getByRole('img', { name: /Vista previa de Tres cosas/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Posts preparados' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => leida).toBe(true);
});

test('Preparar Publicaciones reconoce un afiche anterior y admite un encargo nuevo sin texto', async ({ page }) => {
  await page.setViewportSize(sizes[0]);
  await mockApis(page, 'ALBERGUE', false, true);
  await page.route('**/api/mascotas/afiches/5/', route => route.fulfill({
    json: { id: 5, mascota: 1, estado: 'PENDIENTE', datos_afiche: { nombre: initialShelter.nombre } },
  }));
  const nuevo = {
    id: 6, publicacion: true, estado: 'PENDIENTE', datos_afiche: { mascota: { nombre: 'Luna' } },
    creado_en: '2026-11-29T08:00:00Z', intentos: 0,
  };
  await page.route('**/api/mascotas/afiches/6/', route => route.fulfill({ json: nuevo }));
  await page.route('**/api/mascotas/publicaciones/**', route => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ mascota: 1 });
      return route.fulfill({ status: 201, json: nuevo });
    }
    return route.fulfill({ json: { results: [nuevo], next: null, previous: null } });
  });
  await login(page, 'ALBERGUE');
  await page.goto('/albergue/publicaciones?pedido=5', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Afiche de adopción anterior' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrir afiche original' })).toHaveAttribute('href', '/albergue/mascotas?afiche=1&pedido=5');
  await page.getByRole('link', { name: 'Ver mascotas registradas' }).click();
  const tarjeta = page.getByRole('article', { name: 'Luna', exact: true });
  await tarjeta.getByRole('button', { name: 'Ver opciones de Luna' }).click();
  await tarjeta.getByRole('button', { name: 'Generar afiche con IA' }).click();
  await expect(page).toHaveURL('/albergue/publicaciones?pedido=6');
  const detalle = page.getByRole('region', { name: 'Publicación', exact: true });
  await expect(detalle.getByRole('heading', { name: 'Luna' })).toBeVisible();
  await expect(detalle.getByText('En cola')).toBeVisible();
});

test('Revisión de historias muestra el estado ilustrado solo al recibir una lista vacía', async ({ page }) => {
  await mockApis(page, 'ADMIN');
  let fase = 'error';
  await page.route('**/api/contratos/casos-exito/pendientes/**', route => {
    if (fase === 'error') return route.fulfill({ status: 503, json: { detail: 'Servicio temporalmente indisponible.' } });
    return route.fulfill({ json: { next: null, results: fase === 'pendiente' ? [{
      id: 4, mascota_nombre: 'Milo de prueba', historia: 'Una historia de prueba.', solicitud_id: 8,
      albergue_nombre: 'Refugio de prueba', creado_en: '2026-11-28T00:00:00Z', fotos: [],
    }] : [] } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, 'ADMIN');
  await adminNav(page).getByRole('link', { name: 'Revisión de historias', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Servicio temporalmente indisponible.');
  const titulo = page.getByRole('heading', { name: 'No hay historias pendientes de revisión.' });
  await expect(titulo).toHaveCount(0);

  fase = 'vacia';
  const actualizar = page.getByRole('button', { name: 'Actualizar pendientes' });
  await actualizar.press('Enter');
  await expect(titulo).toBeVisible();
  const panel = page.getByRole('status').filter({ has: titulo });
  await expect(panel).toContainText('¡Gracias por ser parte de la comunidad Petly!');
  await panel.locator('img').evaluate(imagen => imagen.decode());
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  fase = 'pendiente';
  await actualizar.press('Enter');
  await expect(page.getByRole('heading', { name: 'Milo de prueba' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aprobar y publicar' })).toBeVisible();
  await expect(titulo).toHaveCount(0);
});

test('Mi galería guarda una versión, la abre con teclado y permite retirarla sin borrar el post', async ({ page }, testInfo) => {
  await page.setViewportSize(sizes[0]);
  await mockApis(page, 'ALBERGUE', false, true);
  const origen = {
    id: 70, publicacion: true, estado: 'COMPLETADO', creado_en: '2026-11-28T16:00:00Z',
    completado_en: '2026-11-28T17:00:00Z', texto_publicacion: { titulo: 'Una familia para Luna', texto_redes: 'Conoce a Luna.' },
    datos_afiche: { mascota: { nombre: 'Luna' } }, png_url: '/api/mascotas/afiches/70/png/', intentos: 1,
  };
  const imagen = {
    id: 19, pedido_id: 70, titulo: origen.texto_publicacion.titulo, categoria: 'ADOPCION',
    mascota_nombre: 'Luna', evento_titulo: '', lista_en: origen.completado_en,
    guardada_en: '2026-11-29T18:00:00Z', png_url: '/api/mascotas/galeria/19/png/', desactualizada: false,
  };
  const segundaImagen = {
    ...imagen, id: 20, pedido_id: null, titulo: 'Jornada de adopción en Lima',
    categoria: 'EVENTOS', mascota_nombre: '', evento_titulo: 'Jornada de adopción en Lima',
    png_url: '/api/mascotas/galeria/20/png/', desactualizada: true,
  };
  let guardada = false, envios = 0, descargasGaleria = 0, regeneraciones = 0;
  const png = await readFile(process.env.PETLY_QA_GALERIA_PNG ?? 'public/images/carruseles/imagen_4.png');
  const segundoPng = process.env.PETLY_QA_GALERIA_EVENTO
    ? await readFile(process.env.PETLY_QA_GALERIA_EVENTO)
    : png;
  let resolverEducacion;
  const esperarEducacion = new Promise(resolve => { resolverEducacion = resolve; });
  let falloEducacion = false;
  await page.route('**/api/mascotas/afiches/70/', route => route.fulfill({
    json: { ...origen, galeria_id: guardada ? imagen.id : null },
  }));
  await page.route('**/api/mascotas/afiches/71/', route => route.fulfill({
    json: { ...origen, id: 71, estado: 'PENDIENTE', png_url: null, galeria_id: null },
  }));
  await page.route('**/api/mascotas/publicaciones/?*', route => route.fulfill({
    json: { results: [], count: 0, next: null, previous: null },
  }));
  await page.route('**/api/mascotas/afiches/70/png/', route => route.fulfill({ body: png, contentType: 'image/png' }));
  await page.route('**/api/mascotas/afiches/70/regenerar/', route => {
    regeneraciones++;
    return route.fulfill({ status: 201, json: { ...origen, id: 71, estado: 'PENDIENTE', png_url: null } });
  });
  await page.route('**/api/mascotas/afiches/70/galeria/', async route => {
    envios++;
    await new Promise(resolve => setTimeout(resolve, 250));
    guardada = true;
    return route.fulfill({ status: 201, json: imagen });
  });
  await page.route('**/api/mascotas/galeria/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/mascotas/galeria/19/png/') {
      descargasGaleria++;
      return route.fulfill({ body: png, contentType: 'image/png' });
    }
    if (url.pathname === '/api/mascotas/galeria/20/png/') {
      return route.fulfill({ body: segundoPng, contentType: 'image/png' });
    }
    if (route.request().method() === 'DELETE') {
      guardada = false;
      return route.fulfill({ status: 204 });
    }
    const categoria = url.searchParams.get('categoria');
    const consulta = url.searchParams.get('q');
    const seleccion = url.searchParams.get('imagen');
    if (categoria === 'EDUCACION' && !falloEducacion) {
      falloEducacion = true;
      await esperarEducacion;
      return route.fulfill({ status: 503, json: { detail: 'No se pudo cargar la galería.' } });
    }
    const resultados = [];
    if (guardada && (!categoria || categoria === 'ADOPCION') && (!consulta || consulta === 'Luna')) {
      resultados.push(imagen);
    }
    if (!seleccion && !consulta && (!categoria || categoria === 'EVENTOS')) {
      resultados.push(segundaImagen);
    }
    return route.fulfill({ json: { results: resultados, count: resultados.length, next: null, previous: null } });
  });
  await login(page, 'ALBERGUE');
  await page.goto('/albergue/publicaciones?pedido=70', { waitUntil: 'domcontentloaded' });
  const publicaciones = shelterNav(page).getByRole('link', { name: 'Preparar Publicaciones' });
  await expect(publicaciones).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('img', { name: 'Vista previa de Una familia para Luna' })).toBeVisible();
  const guardar = page.getByRole('button', { name: 'Guardar imagen' });
  const descarga = page.getByRole('button', { name: 'Descargar PNG' });
  const [primero, segundo] = await Promise.all([descarga.boundingBox(), guardar.boundingBox()]);
  expect(segundo.x).toBeGreaterThan(primero.x);
  await guardar.dblclick();
  await expect(page.getByRole('button', { name: 'Imagen guardada' })).toBeDisabled();
  expect(envios).toBe(1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Imagen guardada' })).toBeDisabled();
  await page.getByRole('link', { name: 'Ver en Mi galería' }).click();
  await expect(page).toHaveURL('/albergue/galeria?imagen=19');
  await expect(page.getByRole('article', { name: imagen.titulo })).toHaveCount(1);
  await page.goBack();
  await page.getByRole('button', { name: 'Regenerar', exact: true }).click();
  await expect(page).toHaveURL('/albergue/publicaciones?pedido=71');
  expect(regeneraciones).toBe(1);
  await shelterNav(page).getByRole('link', { name: 'Mi galería' }).click();
  await expect(shelterNav(page).getByRole('link', { name: 'Mi galería' })).toHaveAttribute('aria-current', 'page');
  const tarjeta = page.getByRole('article', { name: imagen.titulo });
  const tarjetaEvento = page.getByRole('article', { name: segundaImagen.titulo });
  await expect(tarjeta).toHaveCount(1);
  await expect(tarjeta.getByRole('img', { name: /Afiche de/ })).toBeVisible();
  await expect(tarjetaEvento.getByRole('img', { name: /Afiche de/ })).toBeVisible();
  await expect(page.getByText('2 afiches', { exact: true })).toBeVisible();
  const [primeraTarjeta, segundaTarjeta, frente] = await Promise.all([
    tarjeta.boundingBox(), tarjetaEvento.boundingBox(), tarjeta.locator('.galeria-tarjeta__frente').boundingBox(),
  ]);
  expect(segundaTarjeta.x).toBeGreaterThan(primeraTarjeta.x);
  expect(primeraTarjeta.y + primeraTarjeta.height - frente.y - frente.height).toBeLessThan(24);
  await page.screenshot({ path: testInfo.outputPath('galeria-escritorio.png'), fullPage: true });
  await page.setViewportSize(sizes[1]);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(sizes[1].width);
  await page.screenshot({ path: testInfo.outputPath('galeria-tableta.png'), fullPage: true });
  await page.setViewportSize(sizes[0]);
  await tarjetaEvento.getByRole('button', { name: 'Ver detalles' }).click();
  await expect(tarjetaEvento.getByText('Afiche desactualizado')).toBeVisible();
  await page.getByRole('button', { name: 'Educación' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cargando tu galería' })).toBeVisible();
  resolverEducacion();
  await expect(page.getByText('No se pudo cargar la galería.')).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar carga' }).click();
  await expect(page.getByText('No encontramos imágenes con esos filtros.')).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page.getByRole('searchbox', { name: 'Buscar en mi galería' })).toBeFocused();
  await page.getByRole('button', { name: 'Adopción', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Adopción', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(tarjeta).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Buscar en mi galería' }).fill('Luna');
  const resultadosBusqueda = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/mascotas/galeria/' && url.searchParams.get('q') === 'Luna';
  });
  await page.getByRole('searchbox', { name: 'Buscar en mi galería' }).press('Enter');
  await resultadosBusqueda;
  await expect(page).toHaveURL(/q=Luna/);
  await expect(tarjeta.getByRole('img', { name: /Afiche de/ })).toBeVisible();
  const detalles = tarjeta.getByRole('button', { name: 'Ver detalles' });
  await detalles.focus();
  await page.keyboard.press('Enter');
  await expect(tarjeta.getByRole('heading', { name: imagen.titulo })).toBeVisible();
  await expect(tarjeta.getByRole('button', { name: 'Ver imagen' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(detalles).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(sizes[2]);
  await openShelterMenu(page);
  const galeria = shelterNav(page).getByRole('link', { name: 'Mi galería' });
  await expect(galeria).toHaveAttribute('aria-current', 'page');
  expect(await galeria.evaluate(link => link.previousElementSibling?.textContent?.trim())).toBe('Preparar Publicaciones');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: testInfo.outputPath('galeria-movil.png'), fullPage: true });
  await detalles.press('Enter');
  await expect(tarjeta.locator('.galeria-tarjeta__reverso')).toHaveCSS('animation-name', 'none');
  await page.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(sizes[2].width);
  await page.screenshot({ path: testInfo.outputPath('galeria-movil-detalles.png'), fullPage: true });
  const bajado = page.waitForEvent('download');
  await tarjeta.getByRole('button', { name: 'Descargar PNG' }).click();
  const archivo = await bajado;
  expect(await readFile(await archivo.path())).toEqual(png);
  expect(descargasGaleria).toBeGreaterThanOrEqual(2);
  await expect(tarjeta.getByRole('link', { name: 'Ver publicación' })).toHaveAttribute('href', '/albergue/publicaciones?pedido=70');
  await tarjeta.getByRole('button', { name: 'Quitar de mi galería' }).click();
  await expect(tarjeta.getByRole('button', { name: 'Quitar imagen', exact: true })).toBeFocused();
  await tarjeta.getByRole('button', { name: 'Quitar imagen', exact: true }).press('Enter');
  await expect(tarjeta).toHaveCount(0);
  await expect(page.getByText('Imagen retirada de tu galería.')).toBeVisible();
  await page.goto('/albergue/publicaciones?pedido=70', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Guardar imagen' })).toBeEnabled();
  await expect(page.getByRole('img', { name: 'Vista previa de Una familia para Luna' })).toBeVisible();
});

test('Mi galería conserva el ancho de Todos cuando un filtro devuelve un solo afiche', async ({ page }, testInfo) => {
  const categorias = [
    { codigo: 'ADOPCION', nombre: 'Adopción', titulo: 'Una familia para Luna' },
    { codigo: 'EVENTOS', nombre: 'Eventos', titulo: 'Jornada de adopción' },
    { codigo: 'MOTIVACION', nombre: 'Motivación', titulo: 'Adopta un amigo en Refugio MisCorazones' },
    { codigo: 'EDUCACION', nombre: 'Educación', titulo: 'Cómo preparar la llegada de tu mascota' },
  ];
  const afiches = categorias.map(({ codigo, titulo }, index) => ({
    id: index + 1, pedido_id: null, titulo, categoria: codigo,
    lista_en: '2026-11-28T17:00:00Z', guardada_en: '2026-11-29T18:00:00Z',
    png_url: `/api/mascotas/galeria/${index + 1}/png/`, desactualizada: false,
  }));
  await page.setViewportSize({ width: 1650, height: 960 });
  await mockApis(page, 'ALBERGUE', false, true);
  await page.route(/\/api\/mascotas\/galeria\/(?:\?.*)?$/, route => {
    const categoria = new URL(route.request().url()).searchParams.get('categoria');
    const results = categoria ? afiches.filter(afiche => afiche.categoria === categoria) : afiches;
    return route.fulfill({ json: { results, count: results.length, next: null, previous: null } });
  });
  await page.route('**/api/mascotas/galeria/*/png/', route => route.fulfill({
    path: process.env.PETLY_QA_GALERIA_PNG ?? 'public/images/carruseles/imagen_4.png',
    contentType: 'image/png',
  }));
  await login(page, 'ALBERGUE');
  await page.goto('/albergue/galeria');

  const todos = page.getByRole('button', { name: 'Todos', exact: true });
  const tarjetas = page.locator('.galeria__cuadricula > article');
  for (const size of [{ name: 'escritorio', width: 1650, height: 960 }, ...sizes]) {
    await page.setViewportSize(size);
    await todos.click();
    await expect(tarjetas).toHaveCount(4);
    const anchoEnTodos = (await tarjetas.first().boundingBox()).width;
    for (const { nombre, titulo } of categorias) {
      const filtro = page.getByRole('button', { name: nombre, exact: true });
      await filtro.press('Enter');
      await expect(filtro).toHaveAttribute('aria-pressed', 'true');
      await expect(tarjetas).toHaveCount(1);
      const tarjeta = page.getByRole('article', { name: titulo, exact: true });
      await expect(tarjeta.getByRole('img', { name: `Afiche de ${titulo}` })).toBeVisible();
      const ancho = (await tarjeta.boundingBox()).width;
      expect(Math.abs(ancho - anchoEnTodos)).toBeLessThan(1);
      expect(ancho).toBeGreaterThan(220);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
      if (nombre === 'Motivación' && (size.width === 1650 || size.name === 'movil')) {
        await page.screenshot({ path: testInfo.outputPath(`filtro-motivacion-${size.name}.png`), fullPage: true });
      }
    }
  }
});

test('Preparar Publicaciones distribuye el editor y conserva los datos al recuperar un error', async ({ page }, testInfo) => {
  await page.setViewportSize(sizes[0]);
  await mockApis(page, 'ALBERGUE', false, true);
  const original = 'El pequeño Polo está listo para conocer a su familia.';
  const pedido = {
    id: 79, publicacion: true, estado: 'COMPLETADO', creado_en: '2026-11-28T16:00:00Z',
    completado_en: '2026-11-28T17:00:00Z', texto_publicacion: { titulo: 'Conoce a Polo', texto_redes: original },
    datos_afiche: { mascota: { nombre: 'Polo' } }, png_url: '/api/mascotas/afiches/79/png/', intentos: 1,
  };
  const respond = route => route.fulfill({ json: pedido });
  let textoGuardado = original;
  let vistaPrevia = 0;
  let guardados = 0;
  let programaciones = 0;
  const png = await readFile(process.env.PETLY_QA_AFICHE || 'public/images/carruseles/imagen_4.png');
  await page.route('**/api/mascotas/publicaciones/?*', route => {
    const preparados = new URL(route.request().url()).searchParams.get('preparados') === '1';
    const items = preparados ? [pedido, ...[80, 81, 82].map(id => ({
      ...pedido, id, texto_publicacion: { titulo: `Publicación de adopción de prueba ${id}` },
    }))] : [];
    return route.fulfill({ json: { results: items, count: items.length, previous: null, next: null } });
  });
  await page.route('**/api/mascotas/afiches/79/', async route => {
    if (route.request().method() === 'PATCH') {
      guardados++;
      if (guardados === 1) {
        return route.fulfill({ status: 503, json: { detail: 'No se pudo guardar el texto. Inténtalo de nuevo.' } });
      }
      textoGuardado = route.request().postDataJSON().texto_redes;
      pedido.texto_publicacion.texto_redes = textoGuardado;
    }
    return respond(route);
  });
  await page.route('**/api/mascotas/afiches/79/png/', route => {
    vistaPrevia++;
    if (vistaPrevia === 1) return route.fulfill({ status: 503, json: { detail: 'Vista previa temporalmente no disponible.' } });
    return route.fulfill({ body: png, contentType: 'image/png' });
  });
  await page.route('**/api/mascotas/afiches/79/regenerar/', route => {
    programaciones++;
    expect(route.request().postDataJSON()).toEqual({ necesario_para: '2099-04-01T14:15:00-05:00' });
    return route.fulfill({ status: 201, json: { ...pedido, id: 80, estado: 'PENDIENTE' } });
  });
  await page.route('**/api/mascotas/afiches/80/', route => route.fulfill({
    json: { ...pedido, id: 80, estado: 'PENDIENTE', necesario_para: '2099-04-01T14:15:00-05:00' },
  }));

  await login(page, 'ALBERGUE');
  await shelterNav(page).getByRole('link', { name: 'Preparar Publicaciones' }).click();
  await expect(page.getByText('No hay posts pendientes.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Preparar Publicaciones', exact: true })).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.getByRole('button', { name: 'Posts preparados' }).click();
  await page.getByRole('button', { name: /Conoce a Polo/ }).press('Enter');
  const detalle = page.getByRole('region', { name: 'Publicación', exact: true });
  await expect(detalle).toBeFocused();
  await expect(detalle.getByRole('alert')).toContainText('Vista previa temporalmente no disponible.');
  await detalle.getByRole('button', { name: 'Reintentar vista previa' }).press('Enter');
  const arte = detalle.getByRole('img', { name: 'Vista previa de Conoce a Polo' });
  await expect(arte).toBeVisible();
  const campo = detalle.getByRole('textbox', { name: 'Texto para redes sociales' });
  const guardar = detalle.getByRole('button', { name: 'Guardar texto' });
  await expect(campo).toHaveValue(original);
  await expect(campo).toHaveCSS('border-top-color', 'rgb(105, 140, 125)');
  const [foto, editor] = await Promise.all([arte.boundingBox(), campo.boundingBox()]);
  expect(editor.x).toBeGreaterThan(foto.x + foto.width);
  await expect(guardar).toBeDisabled();
  await campo.fill('   ');
  await guardar.press('Enter');
  await expect(campo).toHaveAccessibleDescription(/Escribe el texto del post/);
  expect(guardados).toBe(0);
  const editado = 'Polo espera una familia. Escribe al albergue para conocerlo.';
  await campo.fill(editado);
  await guardar.press('Enter');
  await expect(detalle.getByRole('alert')).toContainText('No se pudo guardar el texto.');
  await expect(campo).toHaveValue(editado);
  await guardar.dblclick();
  await expect(detalle.getByText('Texto guardado.')).toBeVisible();
  expect(guardados).toBe(2);
  expect(textoGuardado).toBe(editado);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(campo).toHaveValue(editado);
  await expect(arte).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('preparar-publicaciones-escritorio.png'), fullPage: true });

  for (const size of sizes.slice(1)) {
    await page.setViewportSize(size);
    if (size.name === 'movil') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
    await campo.focus();
    await page.keyboard.press('Tab');
    await expect(detalle.getByRole('button', { name: 'Copiar texto' })).toBeFocused();
    await expect(campo).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath(`preparar-publicaciones-${size.name}.png`), fullPage: true });
  }
  await detalle.locator('summary').getByText('Programar nueva versión').press('Enter');
  const fecha = detalle.getByLabel('¿Cuándo lo necesitas listo?');
  await fecha.fill('2000-04-01T14:15');
  await detalle.getByRole('button', { name: 'Guardar programación' }).press('Enter');
  await expect(fecha).toHaveAccessibleDescription(/Elige una fecha y hora futuras/);
  await fecha.fill('2099-04-01T14:15');
  await detalle.getByRole('button', { name: 'Guardar programación' }).press('Enter');
  await expect(page).toHaveURL('/albergue/publicaciones?pedido=80');
  expect(programaciones).toBe(1);
  await expect(detalle.getByText('En cola')).toBeVisible();
});
