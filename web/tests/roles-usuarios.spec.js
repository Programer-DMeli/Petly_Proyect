import { expect, test } from '@playwright/test';

const correo = 'persona.con.un.correo.muy.largo.para.verificar.que.se.puede.leer@example.test';
const cuentas = [
  { id: 4, correo, username: 'perfil-de-prueba', nombres: 'María', apellidos: 'Cruz', rol: 'ADOPTANTE' },
  { id: 6, correo: 'eliminado+6@petly.invalid', rol: 'ADMIN', cuentaEliminada: true },
  { id: 7, correo: 'suspendida@example.test', rol: 'ALBERGUE', cuentaSuspendida: true },
  { id: 5, correo: 'refugio@example.test', nombres: 'Sol', apellidos: 'Flores', rol: 'ALBERGUE' },
];

for (const ancho of [1440, 390]) {
  test(`Roles y cuentas conserva datos y acciones en ${ancho}px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const identidad = { id: '1', correo: 'admin@example.test', rol: 'ADMIN' };
    const cambios = [];
    let usuarios = cuentas.map(cuenta => ({ cuentaSuspendida: false, cuentaEliminada: false, ...cuenta }));
    let fallar = true;
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const responder = (json, status = 200) => route.fulfill({ json, status });
      if (path === '/api/auth/refresh') return responder({}, 401);
      if (path === '/api/auth/login') return responder({ token: 'test-admin', expiresIn: 3600, user: identidad });
      if (path === '/api/auth/me') return responder(identidad);
      if (path === '/api/admin/usuarios') return fallar ? responder({ detail: 'Servicio no disponible.' }, 503) : responder(usuarios);
      if (path === '/api/admin/usuarios/4' && route.request().method() === 'DELETE') {
        cambios.push('baja');
        usuarios = usuarios.filter(cuenta => cuenta.id !== 4);
        return route.fulfill({ status: 204 });
      }
      if (path.endsWith('/4/reactivacion')) {
        cambios.push('reactivacion');
        usuarios = usuarios.map(cuenta => cuenta.id === 4 ? { ...cuenta, cuentaSuspendida: false } : cuenta);
        return responder(usuarios[0]);
      }
      if (path.endsWith('/4/rol') || path.endsWith('/4/suspension')) {
        const datos = route.request().postDataJSON();
        cambios.push(datos);
        usuarios = usuarios.map(cuenta => cuenta.id !== 4 ? cuenta : {
          ...cuenta, ...(datos.rol ? { rol: datos.rol } : { cuentaSuspendida: true, motivoSuspension: datos.motivo }),
        });
        return responder(usuarios[0]);
      }
      return responder({ total_adopciones: 0, total_albergues: 0, albergues: [], adopciones_recientes: [], total: 0, recientes: [] });
    });
    await page.goto('/acceso');
    await page.getByLabel('Correo electrónico', { exact: true }).fill(identidad.correo);
    await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL('/administracion');
    const abrir = page.getByRole('button', { name: 'Abrir menú de navegación' });
    if (ancho === 390) await abrir.click();
    await page.getByRole('navigation', { name: 'Navegación de administración' }).getByRole('link', { name: 'Roles y cuentas' }).click();
    await expect(page.getByRole('heading', { name: 'Roles y cuentas' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Servicio no disponible.');
    fallar = false;
    await page.getByRole('button', { name: 'Actualizar lista' }).click();

    const tabla = page.getByRole('table', { name: 'Cuentas registradas' });
    const fila = tabla.getByRole('row').filter({ hasText: correo });
    const cuenta = fila.getByText(correo, { exact: true });
    await expect(cuenta).toBeVisible();
    expect(await cuenta.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await fila.evaluate(el => getComputedStyle(el).display)).toBe(ancho === 390 ? 'grid' : 'table-row');

    const buscar = page.getByRole('searchbox', { name: 'Buscar por correo, nombre o rol' });
    expect(await buscar.evaluate(el => parseFloat(getComputedStyle(el).paddingInlineStart))).toBeGreaterThan(32);
    for (const consulta of ['persona.con.un.correo', 'María Cruz']) {
      await buscar.fill(consulta);
      await expect(tabla.locator('tbody tr')).toHaveCount(1);
      await expect(cuenta).toBeVisible();
    }
    await buscar.fill('Albergue');
    await expect(tabla.locator('tbody tr')).toHaveCount(2);
    await expect(tabla.getByText('refugio@example.test', { exact: true })).toBeVisible();
    await buscar.fill('no-existe');
    await expect(page.getByText('No hay cuentas que coincidan con la búsqueda.')).toBeVisible();
    await buscar.fill('eliminado+6');
    await expect(page.getByText('No hay cuentas que coincidan con la búsqueda.')).toBeVisible();
    await buscar.fill('suspendida@example.test');
    await expect(tabla.getByText('Suspendida', { exact: true })).toBeVisible();
    await buscar.clear();
    await expect(tabla.locator('tbody tr')).toHaveCount(3);

    const selector = fila.getByLabel('Nuevo rol para ' + correo);
    const guardar = fila.getByRole('button', { name: 'Guardar rol' });
    await expect(selector.locator('option')).toHaveText(['Adoptante', 'Albergue']);
    await expect(guardar).toBeDisabled();
    await selector.selectOption('ALBERGUE');
    await guardar.press('Enter');
    const cambio = page.getByRole('dialog', { name: '¿Cambiar el rol de esta cuenta?' });
    await expect(cambio).toContainText(correo);
    await expect(cambio).toContainText('Adoptante a Albergue');
    const confirmar = cambio.getByRole('button', { name: 'Confirmar cambio' });
    await expect(confirmar).toBeDisabled();
    await cambio.getByLabel('Motivo del cambio (obligatorio)').fill('Corrección de prueba');
    await cambio.getByRole('button', { name: 'Cancelar' }).press('Enter');
    await expect(selector).toBeFocused();
    await expect(guardar).toBeDisabled();
    expect(cambios).toEqual([]);

    await selector.selectOption('ALBERGUE');
    await guardar.press('Enter');
    await cambio.getByLabel('Motivo del cambio (obligatorio)').fill('Corrección de prueba');
    await confirmar.press('Enter');
    await expect(cambio).toHaveCount(0);
    expect(cambios).toEqual([{ rol: 'ALBERGUE', motivo: 'Corrección de prueba' }]);

    await expect(tabla.locator('summary')).toHaveCount(0);
    await fila.getByRole('button', { name: 'Activa. Suspender cuenta', exact: true }).click();
    const suspension = page.getByRole('dialog', { name: 'Suspender cuenta' });
    await expect(suspension.getByRole('button', { name: 'Confirmar suspensión' })).toBeDisabled();
    await suspension.getByLabel('Motivo (obligatorio)').fill('Suspensión de prueba');
    await suspension.getByRole('button', { name: 'Confirmar suspensión' }).press('Enter');
    await expect(fila.getByText('Suspendida', { exact: true })).toBeVisible();
    await expect(page.getByText(/quedó suspendida/)).toBeVisible();
    await expect(tabla.locator('tbody tr')).toHaveCount(3);
    expect(cambios.at(-1)).toEqual({ motivo: 'Suspensión de prueba', hasta: null });

    const suspendida = fila.getByRole('button', { name: 'Suspendida. Reactivar cuenta', exact: true });
    await suspendida.press('Enter');
    const reactivacion = page.getByRole('dialog', { name: 'Reactivar cuenta' });
    await reactivacion.getByRole('button', { name: 'Cancelar' }).press('Enter');
    await expect(suspendida).toBeFocused();
    expect(cambios).not.toContain('reactivacion');
    await suspendida.press('Enter');
    await reactivacion.getByRole('button', { name: 'Confirmar reactivación' }).press('Enter');
    await expect(fila.getByRole('button', { name: 'Activa. Suspender cuenta', exact: true })).toBeVisible();
    expect(cambios.at(-1)).toBe('reactivacion');

    const papelera = fila.getByRole('button', { name: 'Eliminar cuenta de ' + correo, exact: true });
    await papelera.press('Enter');
    const baja = page.getByRole('dialog', { name: '¿Eliminar esta cuenta?' });
    await expect(baja).toContainText(correo);
    await baja.getByRole('button', { name: 'Cancelar' }).press('Enter');
    await expect(papelera).toBeFocused();
    expect(cambios).not.toContain('baja');
    await papelera.click();
    await baja.getByRole('button', { name: 'Eliminar cuenta', exact: true }).press('Enter');
    await expect(fila).toHaveCount(0);
    await expect(page.getByText(/se dio de baja/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Actualizar lista' })).toBeFocused();
    expect(cambios.filter(cambio => cambio === 'baja')).toHaveLength(1);
  });
}
