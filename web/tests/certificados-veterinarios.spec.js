import { test, expect } from '@playwright/test';

const metadataPath = '/api/mascotas/1/certificados-veterinarios/';
const pdfPath = metadataPath + 'VACUNACION/';

for (const scenario of ['verificado', 'PDF no disponible', 'pendiente', 'sin documentos', 'sin permiso', 'error del servidor']) {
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
    let fallosPdf = 0;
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
          expect(['verificado', 'PDF no disponible']).toContain(scenario);
          if (scenario === 'PDF no disponible' && fallosPdf++ === 0) return route.fulfill({ status: 503 });
          return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' });
        }
        if (scenario === 'sin permiso') return route.fulfill({ status: 404, json: { detail: 'No encontrado.' } });
        if (scenario === 'error del servidor') return route.fulfill({ status: 500 });
        const certificados = scenario === 'sin documentos' ? [] : [{
          tipo: 'VACUNACION', validacion: ['verificado', 'PDF no disponible'].includes(scenario) ? 'VERIFICADO' : 'PENDIENTE',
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
    await expect(detalle.getByText('2 años', { exact: true })).toBeVisible();
    await expect(detalle.getByText('Sin fotografía', { exact: true })).toBeVisible();

    const ver = detalle.locator('summary').filter({ hasText: /^\s*Ver certificados\s*$/ });
    if (['sin documentos', 'sin permiso', 'error del servidor'].includes(scenario)) {
      await expect(detalle.getByRole('alert')).toHaveCount(0);
      await expect(detalle.locator('.feedback.error')).toHaveCount(0);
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
    if (scenario === 'PDF no disponible') {
      await expect(detalle.getByRole('status')).toHaveText('El certificado no está disponible por el momento.');
      await expect(detalle.getByRole('alert')).toHaveCount(0);
      await expect(detalle.locator('iframe')).toHaveCount(0);
      await detalle.getByRole('button', { name: 'Volver a intentar' }).click();
    }
    await expect(detalle.locator('iframe')).toHaveAttribute('title', 'Certificado de vacunación');
    const descarga = page.waitForEvent('download');
    await detalle.getByRole('link', { name: 'Descargar PDF' }).click();
    expect((await descarga).suggestedFilename()).toBe('Certificado de vacunación.pdf');
    expect(consultas).toEqual(scenario === 'PDF no disponible' ? [metadataPath, pdfPath, pdfPath] : [metadataPath, pdfPath]);
  });
}
