import { test, expect } from '@playwright/test';

const metadataPath = '/api/mascotas/1/certificados-veterinarios/';
const pdfPath = metadataPath + 'VACUNACION/';

for (const scenario of ['verificado', 'pendiente', 'sin documentos', 'sin permiso', 'error del servidor']) {
  test(`ficha interna de mascota: ${scenario}`, async ({ page }) => {
    if (scenario === 'verificado') await page.setViewportSize({ width: 390, height: 844 });
    const usuario = { id: '8', correo: 'albergue@example.test', rol: 'ALBERGUE' };
    const mascota = {
      id: 1, nombre: 'Nube', especie: 'GATO', sexo: 'HEMBRA', tamanio: 'MEDIANO',
      temperamento: 'SOCIABLE', energia: 'MEDIA', edad_anos: 2, edad_meses: 0,
      descripcion: '', estado: 'DISPONIBLE',
      registros_clinicos: [{ id: 1, tipo: 'DESPARASITACION', fecha: '2025-03-12' }],
    };
    const consultas = [];
    await page.route('**/api/**', async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === '/api/auth/refresh') return route.fulfill({ status: 401 });
      if (path === '/api/auth/login') return route.fulfill({
        json: { token: 'prueba-8', expiresIn: 3600, user: usuario },
      });
      if (path === '/api/auth/me') return route.fulfill({ json: usuario });
      if (path === '/api/albergues/mi-perfil/') return route.fulfill({ json: {
        id: 1, nombre: 'Refugio', direccion: 'Lima', telefono: '999000111', email: usuario.correo,
      } });
      if (path === '/api/mascotas/1/') return route.fulfill({ json: mascota });
      if (path === metadataPath || path === pdfPath) {
        consultas.push(path);
        expect(request.headers().authorization).toBe('Bearer prueba-8');
        expect(request.method()).toBe('GET');
        if (path === pdfPath) {
          expect(scenario).toBe('verificado');
          return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' });
        }
        if (scenario === 'sin permiso') return route.fulfill({ status: 404, json: { detail: 'No encontrado.' } });
        if (scenario === 'error del servidor') return route.fulfill({ status: 500 });
        const certificados = scenario === 'sin documentos' ? [] : [{
          tipo: 'VACUNACION', validacion: scenario === 'verificado' ? 'VERIFICADO' : 'PENDIENTE',
        }];
        return route.fulfill({ json: { certificados } });
      }
      return route.fulfill({ json: { results: path === '/api/mascotas/' ? [mascota] : [], next: null } });
    });

    await page.goto('/acceso');
    await page.getByLabel('Correo electrónico', { exact: true }).fill(usuario.correo);
    await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/\/albergue$/);
    await page.evaluate(() => {
      window.history.pushState({}, '', '/albergue/mascotas');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    const opciones = page.getByRole('button', { name: 'Ver opciones de Nube', exact: true });
    if (scenario === 'verificado') {
      await opciones.click();
      await page.getByRole('link', { name: 'Editar mascota', exact: true }).click();
      const formulario = page.locator('#registrar-mascota');
      await expect(formulario.getByRole('region', { name: 'Registros clínicos' })).toBeVisible();
      await expect(formulario.getByText('Certificados veterinarios', { exact: true })).toHaveCount(0);
      expect(consultas).toEqual([]);
      await page.getByRole('button', { name: 'Cancelar edición' }).click();
    }

    await opciones.click();
    const metadatos = page.waitForResponse(response => new URL(response.url()).pathname === metadataPath);
    await page.getByRole('button', { name: 'Ver mascota', exact: true }).click();
    await metadatos;
    const detalle = page.getByRole('dialog', { name: 'Nube' });
    await expect(detalle).toBeVisible();
    await expect(detalle.getByText('Historial clínico', { exact: true })).toBeVisible();
    await expect(detalle.getByText('12/03/2025', { exact: true })).toBeVisible();

    const ver = detalle.locator('summary').filter({ hasText: /^Ver certificados$/ });
    if (['sin documentos', 'sin permiso', 'error del servidor'].includes(scenario)) {
      if (scenario === 'error del servidor') {
        await expect(detalle.getByRole('alert')).toHaveText('No se pudieron consultar los certificados.');
      }
      await expect(ver).toHaveCount(0);
      expect(consultas).toEqual([metadataPath]);
      return;
    }

    await ver.press('Enter');
    const vacunacion = detalle.locator('summary').filter({ hasText: /^Certificado de vacunación$/ });
    if (scenario === 'pendiente') {
      await expect(detalle.getByText(/Firma pendiente de verificación/)).toBeVisible();
      await expect(vacunacion).toHaveCount(0);
      expect(consultas).toEqual([metadataPath]);
      return;
    }
    expect(consultas).toEqual([metadataPath]);
    await vacunacion.press('Enter');
    await expect(detalle.locator('iframe')).toHaveAttribute('title', 'Certificado de vacunación');
    const descarga = page.waitForEvent('download');
    await detalle.getByRole('link', { name: 'Descargar PDF' }).click();
    expect((await descarga).suggestedFilename()).toBe('Certificado de vacunación.pdf');
    expect(consultas).toEqual([metadataPath, pdfPath]);
  });
}
