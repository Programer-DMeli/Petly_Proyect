import { expect, test } from '@playwright/test';

const analitica = '/api/acceso/analitica/adopciones/';
const rankingApi = `${analitica}ranking/`;
const gato = { especie: 'GATO', nombre_especie: 'Gato' };
const perro = { especie: 'PERRO', nombre_especie: 'Perro' };

function conteo(mascotas_ingresadas, mascotas_entregadas, tasa_adopcion, dias_promedio) {
  return { mascotas_ingresadas, mascotas_entregadas, tasa_adopcion, dias_promedio };
}

async function abrirAnalitica(page, resolverRanking, exportaciones = []) {
  const usuario = { id: '2', correo: 'admin@example.test', rol: 'ADMIN' };
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/api/auth/refresh') return route.fulfill({ status: 401 });
    if (path === '/api/auth/login') return route.fulfill({ json: { token: 'token-admin', expiresIn: 3600, user: usuario } });
    if (path === '/api/auth/me') return route.fulfill({ json: usuario });
    if (path === '/api/acceso/administracion/inicio/') {
      return route.fulfill({ json: { total_adopciones: 3, total_albergues: 0, albergues: [], adopciones_recientes: [] } });
    }
    if (path === '/api/admin/usuarios/resumen') return route.fulfill({ json: { total: 1, recientes: [] } });
    if (path === rankingApi) {
      expect(route.request().headers().authorization).toBe('Bearer token-admin');
      return resolverRanking(route, url.searchParams);
    }
    if (path === analitica) {
      const filtrado = url.searchParams.has('desde');
      const total = filtrado ? 1 : 3;
      return route.fulfill({ json: {
        total_adopciones: total,
        por_mes: [{ anio: 2026, mes: 1, total }],
        por_mes_especie: [
          { anio: 2026, mes: 1, especie: 'PERRO', total: 1 },
          ...filtrado ? [] : [
            { anio: 2026, mes: 1, especie: 'GATO', total: 1 },
            { anio: 2026, mes: 1, especie: 'OTRO', total: 1 },
          ],
        ],
        por_especie: [
          { especie: 'PERRO', nombre: 'Perro', total: 1 },
          { especie: 'GATO', nombre: 'Gato', total: filtrado ? 0 : 1 },
          { especie: 'OTRO', nombre: 'Otro', total: filtrado ? 0 : 1 },
        ],
      } });
    }
    if (path === `${analitica}exportar/`) {
      exportaciones.push(Object.fromEntries(url.searchParams));
      return route.fulfill({ contentType: 'application/octet-stream', body: 'Contenido simulado' });
    }
    return route.fulfill({ json: { count: 0, results: [], next: null } });
  });

  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill(usuario.correo);
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL('/administracion');
  const menu = page.getByRole('button', { name: 'Abrir menú de navegación' });
  if (page.viewportSize().width < 1180) await menu.click();
  await page.getByRole('navigation', { name: 'Navegación de administración' })
    .getByRole('link', { name: 'Analítica de adopciones', exact: true }).click();
  await expect(page).toHaveURL(/\/administracion\/analitica\/adopciones$/);
  return page.getByRole('region', { name: 'Ranking de adopción' });
}

for (const width of [1440, 390]) {
  test('actualiza las métricas, las agrupaciones y las descargas a ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const consultas = [];
    const exportaciones = [];
    const ranking = await abrirAnalitica(page, (route, filtros) => {
      const agrupacion = filtros.get('agrupacion');
      const desde = filtros.get('desde');
      const hasta = filtros.get('hasta');
      consultas.push({ agrupacion, desde, hasta });
      const grupos = agrupacion === 'especie' ? [
        { ...gato, raza: null, ...conteo(4, 1, 25, 4) },
        { ...perro, raza: null, ...conteo(4, 2, 50, 4.5) },
      ] : agrupacion === 'albergue' ? [
        { albergue_id: 14, albergue_nombre: 'Refugio del sur', ...conteo(1, 0, 0, null) },
        { albergue_id: 18, albergue_nombre: 'Refugio del norte', ...conteo(2, 1, 50, 8) },
      ] : desde ? [
        { ...perro, raza: 'Labrador', ...conteo(1, 1, 100, 8) },
      ] : [
        { ...gato, raza: null, ...conteo(1, 0, 0, null) },
        { ...perro, raza: 'Labrador', ...conteo(3, 2, 66.67, 4.5) },
      ];
      return route.fulfill({ json: { grupos, hasta: hasta ?? '2026-11-23', totales: conteo(8, 3, 37.5, 4.3) } });
    }, exportaciones);

    await expect(ranking.locator('tbody tr').first()).toContainText('Gato');
    await expect(ranking.locator('tbody tr').first()).toContainText(/25\s*%/);
    await expect(ranking.locator('tbody tr').nth(1)).toContainText(/50\s*%/);
    await expect(ranking.getByRole('columnheader', { name: 'Tasa de adopción' })).toHaveAttribute('aria-sort', 'ascending');
    await expect(page.getByRole('heading', { name: 'Análisis de adopciones' })).toBeVisible();
    const resumen = page.getByRole('region', { name: 'Resumen de adopciones' });
    await expect(resumen.locator('.adoption-analytics__total strong')).toHaveText('3');
    await expect(page.getByRole('listitem', { name: /3 adopciones.*Perros: 1.*Gatos: 1/ })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Series del gráfico' })).toContainText('Otras especies');
    await expect(page.locator('.adoption-analytics__species dd')).toHaveText(['1', '1']);
    await expect(page.locator('.adoption-analytics__species dt')).toHaveText(['Perro', 'Gato']);
    const caritas = page.locator('.adoption-analytics__species .adoption-analytics__species-icon');
    await expect(caritas).toHaveCount(2);
    await expect(caritas.first()).toHaveCSS('background-position-x', '0%');
    await expect(caritas.last()).toHaveCSS('background-position-x', '100%');
    expect((await page.request.get('/images/analisis-caritas.png')).ok()).toBe(true);
    await ranking.getByRole('radio', { name: 'Por especie' }).press('ArrowRight');
    await expect(ranking.getByRole('radio', { name: 'Por raza' })).toBeChecked();
    await expect(ranking.getByRole('rowheader', { name: 'Sin identificar' })).toBeVisible();
    await expect(ranking.locator('tbody tr').first()).toContainText(/0\s*%/);
    await expect(ranking.locator('tbody tr').first()).toContainText('Sin datos');

    await page.getByLabel('Desde', { exact: true }).fill('2026-01-01');
    await page.getByLabel('Hasta', { exact: true }).fill('2025-12-31');
    await expect(page.getByRole('alert')).toContainText('La fecha inicial debe ser igual o anterior a la final.');
    await expect(page.getByRole('button', { name: 'Aplicar periodo' })).toBeDisabled();
    await page.getByLabel('Hasta', { exact: true }).fill('2026-01-10');
    expect(consultas.at(-1)).toEqual({ agrupacion: 'raza', desde: null, hasta: null });
    await page.getByRole('button', { name: 'Aplicar periodo' }).press('Enter');
    await expect(ranking.locator('tbody tr')).toHaveCount(1);
    await expect(ranking.getByRole('rowheader', { name: 'Labrador' })).toBeVisible();
    expect(consultas.at(-1)).toEqual({ agrupacion: 'raza', desde: '2026-01-01', hasta: '2026-01-10' });

    await expect(resumen.locator('.adoption-analytics__total strong')).toHaveText('1');
    await expect(resumen).toContainText('Periodo aplicado');
    await expect(page.getByRole('listitem', { name: /1 adopción.*Perros: 1.*Gatos: 0/ })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Series del gráfico' })).not.toContainText('Otras especies');
    await expect(page.locator('.adoption-analytics__species dd')).toHaveText(['1', '0']);
    await ranking.getByRole('radio', { name: 'Por raza' }).press('ArrowRight');
    await expect(ranking.getByRole('rowheader', { name: 'Refugio del sur' })).toBeVisible();
    await expect(ranking.locator('tfoot tr')).toContainText('Total');
    await expect(ranking.locator('time')).toHaveAttribute('datetime', '2026-01-10');
    expect(consultas.at(-1)).toEqual({ agrupacion: 'albergue', desde: '2026-01-01', hasta: '2026-01-10' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await ranking.locator('tbody tr').first().evaluate(el => getComputedStyle(el).display))
      .toBe(width === 390 ? 'grid' : 'table-row');

    // Editar el formulario sin aplicarlo no debe cambiar el periodo exportado.
    await page.getByLabel('Hasta', { exact: true }).fill('2026-01-12');
    for (const [nombre, formato] of [['Excel', 'xlsx'], ['PDF', 'pdf']]) {
      const evento = page.waitForEvent('download');
      await page.getByRole('button', { name: `Descargar ${nombre}`, exact: true }).click();
      expect((await evento).suggestedFilename()).toBe(`reporte-adopciones-2026-01-01-a-2026-01-10.${formato}`);
      expect(exportaciones.at(-1)).toEqual({ formato, desde: '2026-01-01', hasta: '2026-01-10' });
    }
  });
}

test('muestra un error del ranking y permite reintentar hasta obtener un periodo vacío', async ({ page }) => {
  let intentos = 0;
  const ranking = await abrirAnalitica(page, route => {
    if (++intentos === 1) return route.fulfill({ status: 503, json: { detail: 'Ranking temporalmente indisponible.' } });
    return route.fulfill({ json: { grupos: [], hasta: '2026-11-23', totales: conteo(0, 0, null, null) } });
  });
  await expect(ranking.getByRole('alert')).toContainText('Ranking temporalmente indisponible.');
  await ranking.getByRole('button', { name: 'Reintentar ranking' }).click();
  await expect(ranking.getByText(/Sin datos.*No hubo ingresos/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Descargar Excel' })).toBeEnabled();
});

test('Por albergue sigue funcionando con la respuesta anterior de Django', async ({ page }) => {
  const errores = [];
  page.on('pageerror', error => errores.push(error.message));
  const ranking = await abrirAnalitica(page, (route, filtros) => {
    if (filtros.get('agrupacion') === 'albergue') {
      return route.fulfill({ json: { albergues: filtros.has('hasta') ? [] : [
        { albergue_id: 1, albergue__nombre: 'Refugio de prueba', total: 3 },
      ] } });
    }
    return route.fulfill({ json: { hasta: '2026-02-30', grupos: [], totales: conteo(0, 0, null, null) } });
  });
  await expect(ranking.getByText('Fecha de corte:', { exact: true }).locator('..')).toContainText('Sin datos');

  await ranking.getByText('Por albergue', { exact: true }).click();
  const entregas = ranking.getByRole('table', { name: 'Entregas por albergue' });
  await expect(entregas.getByRole('rowheader', { name: 'Refugio de prueba' })).toBeVisible();
  await expect(entregas.getByRole('cell', { name: '3' })).toBeVisible();
  await expect(ranking.getByRole('columnheader', { name: 'Entregadas' })).toHaveAttribute('aria-sort', 'descending');

  await page.getByLabel('Hasta', { exact: true }).fill('2026-01-10');
  await page.getByRole('button', { name: 'Aplicar periodo' }).press('Enter');
  await expect(ranking.getByText('No hay entregas confirmadas en el periodo seleccionado.')).toBeVisible();
  await ranking.getByRole('radio', { name: 'Por albergue' }).press('ArrowLeft');
  await expect(ranking.getByRole('radio', { name: 'Por raza' })).toBeChecked();
  await expect(ranking.getByRole('rowheader', { name: 'Total' })).toBeVisible();
  expect(errores).toEqual([]);
});
