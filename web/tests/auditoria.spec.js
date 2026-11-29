import { expect, test } from '@playwright/test';

const eventos = [
  {
    eventoId: '1', actorUsuarioId: 67, actorNombre: 'Administración de prueba', actorRol: 'ADMIN',
    accion: 'USUARIO_ROL_ACTUALIZADO', origen: 'SPRING', recursoTipo: 'USUARIO', recursoId: '68',
    ocurridoEn: '2026-11-28T20:29:00', detalle: 'ADOPTANTE → ALBERGUE. Motivo: Corrección de prueba',
  },
  {
    eventoId: '2', actorUsuarioId: 2, actorNombre: null, actorRol: 'ALBERGUE',
    accion: 'SOLICITUD_RECHAZADA', origen: 'DJANGO', recursoTipo: 'SOLICITUD_ADOPCION', recursoId: '22',
    ocurridoEn: '2026-11-25T11:52:00',
  },
];

for (const ancho of [1440, 390]) {
  test('Registro de actividad consulta y muestra eventos a ' + ancho + 'px', async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const identidad = { id: '67', correo: 'admin@example.test', rol: 'ADMIN' };
    let fallar = true;
    let registroVacio = false;
    const consultas = [];
    await page.route('**/api/**', route => {
      const url = new URL(route.request().url());
      const responder = (json, status = 200) => route.fulfill({ json, status });
      if (url.pathname === '/api/auth/refresh') return responder({}, 401);
      if (url.pathname === '/api/auth/login') return responder({ token: 'test-admin', expiresIn: 3600, user: identidad });
      if (url.pathname === '/api/auth/me') return responder(identidad);
      if (url.pathname === '/api/admin/auditoria') {
        expect(route.request().method()).toBe('GET');
        const params = Object.fromEntries(url.searchParams);
        consultas.push(params);
        if (fallar) return responder({ detail: 'Servicio no disponible.' }, 503);
        const number = Number(params.pagina);
        const filtrado = Boolean(params.accion);
        const vacio = registroVacio || params.accion === 'NO_EXISTE';
        const content = vacio ? [] : [eventos[number]];
        return responder({ content, number, totalElements: vacio ? 0 : filtrado ? 1 : 21,
          totalPages: vacio ? 0 : filtrado ? 1 : 2, last: vacio || filtrado || number === 1 });
      }
      return responder({ total_adopciones: 0, total_albergues: 0, albergues: [], adopciones_recientes: [], total: 0, recientes: [] });
    });

    await page.goto('/acceso');
    await page.getByLabel('Correo electrónico', { exact: true }).fill(identidad.correo);
    await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL('/administracion');
    if (ancho === 390) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
    await page.getByRole('navigation', { name: 'Navegación de administración' })
      .getByRole('link', { name: 'Registro de actividad' }).click();
    await expect(page).toHaveURL('/administracion/auditoria');
    await expect(page.getByRole('heading', { name: 'Registro de actividad' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Servicio no disponible.');

    fallar = false;
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByText('21 eventos encontrados')).toBeVisible();
    const fila = page.getByRole('row').filter({ hasText: 'Administración de prueba' });
    await expect(fila).toContainText('Usuario #67 · ADMIN');
    await expect(page.getByRole('columnheader', { name: 'Origen', exact: true })).toHaveCount(0);
    await expect(fila.getByRole('cell')).toHaveCount(4);
    await expect(fila).not.toContainText('SPRING');
    await expect(fila).toContainText('USUARIO #68');
    expect(await fila.evaluate(el => getComputedStyle(el).display)).toBe(ancho === 390 ? 'grid' : 'table-row');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const detalle = fila.getByText('Motivo: Corrección de prueba', { exact: false });
    await expect(detalle).toBeHidden();
    await fila.getByRole('button', { name: 'Ver detalles' }).press('Enter');
    await expect(detalle).toBeVisible();
    await fila.getByRole('button', { name: 'Ocultar detalles' }).press('Space');
    await expect(detalle).toBeHidden();

    await page.getByRole('button', { name: 'Siguiente' }).click();
    await expect(page.getByText('Página 2 de 2')).toBeVisible();
    await expect(page.getByText('Usuario #2', { exact: true })).toBeVisible();
    await expect(page.getByText('DJANGO', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Actualizar' }).click();
    await expect(page.getByText('Página 2 de 2')).toBeVisible();
    expect(consultas.at(-1)).toEqual({ pagina: '1', tamano: '20' });
    await expect(page.locator('datalist option')).toHaveCount(2);

    const actor = page.getByLabel('ID del actor');
    const accion = page.getByLabel('Acción', { exact: true });
    const desde = page.getByLabel('Desde', { exact: true });
    const hasta = page.getByLabel('Hasta', { exact: true });
    const aplicar = page.getByRole('button', { name: 'Aplicar filtros' });
    const anteriores = consultas.length;
    for (const invalido of ['0', '1.5', '9223372036854775808']) {
      await actor.fill(invalido);
      await aplicar.click();
      await expect(page.getByRole('alert')).toContainText('entero positivo');
    }
    await actor.fill('67');
    await desde.fill('2026-11-28');
    await hasta.fill('2026-11-25');
    await aplicar.click();
    await expect(page.getByRole('alert')).toContainText('Desde debe ser igual o anterior a Hasta');
    expect(consultas).toHaveLength(anteriores);

    await hasta.fill('2026-11-28');
    await accion.fill('USUARIO_ROL');
    await aplicar.press('Enter');
    await expect(page.getByText('1 evento encontrado')).toBeVisible();
    expect(consultas.at(-1)).toEqual({
      pagina: '0', tamano: '20', actorId: '67', accion: 'USUARIO_ROL', desde: '2026-11-28', hasta: '2026-11-28',
    });

    await accion.fill('NO_EXISTE');
    await aplicar.click();
    await expect(page.getByText('No hay eventos que coincidan con estos filtros.')).toBeVisible();
    registroVacio = true;
    const limpiar = page.getByRole('button', { name: 'Limpiar' });
    await limpiar.click();
    await expect(page.getByText('Aún no hay eventos registrados.')).toBeVisible();
    for (const campo of [actor, accion, desde, hasta]) await expect(campo).toHaveValue('');
    expect(consultas.at(-1)).toEqual({ pagina: '0', tamano: '20' });

    const totalConsultas = consultas.length;
    await limpiar.click();
    await expect.poll(() => consultas.length).toBe(totalConsultas + 1);
  });
}
