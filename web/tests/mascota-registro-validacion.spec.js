import { test, expect } from '@playwright/test';

for (const viewport of [
  { width: 1672, height: 941, columns: 4 },
  { width: 834, height: 1112, columns: 2 },
  { width: 390, height: 844, columns: 1 },
]) {
  test(`Registrar mascota conserva validación y guardado en ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    let attempts = 0;
    let releaseSave;
    const saveGate = new Promise(resolve => { releaseSave = resolve; });
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/auth/refresh') return route.fulfill({ status: 401 });
      if (path === '/api/auth/login')
        return route.fulfill({
          json: {
            token: 'prueba',
            expiresIn: 3600,
            user: { id: '8', correo: 'albergue@example.test', rol: 'ALBERGUE' },
          },
        });
      if (path === '/api/auth/me')
        return route.fulfill({
          json: { id: '8', correo: 'albergue@example.test', rol: 'ALBERGUE' },
        });
      if (path === '/api/configuracion/limite-imagen') {
        return route.fulfill({ json: { maxImagenMb: 5 } });
      }
      if (path === '/api/albergues/mi-perfil/')
        return route.fulfill({
          json: {
            id: 1,
            nombre: 'Refugio de prueba',
            direccion: 'Lima',
            telefono: '999000111',
            email: 'albergue@example.test',
          },
        });
      if (path === '/api/mascotas/' && route.request().method() === 'POST') {
        attempts++;
        expect(route.request().postData()).toMatch(/name="nombre"\r\n\r\nLazy/);
        if (attempts === 1) {
          expect(route.request().postData()).toMatch(/name="edad_anos"\r\n\r\n1\r\n/);
          expect(route.request().postData()).toMatch(/name="edad_meses"\r\n\r\n2\r\n/);
        } else {
          expect(route.request().postData()).toMatch(/name="edad_anos"\r\n\r\n\r\n/);
          expect(route.request().postData()).toMatch(/name="edad_meses"\r\n\r\n0\r\n/);
          expect(route.request().postData()).toContain('name="evidencia_vacunacion"; filename="vacuna.png"');
          expect(route.request().postData()).toContain('name="foto_principal"; filename="lazy.png"');
          await saveGate;
        }
        return attempts === 1
          ? route.fulfill({
              status: 400,
              json: { foto_principal: ['Usa una fotografía JPEG o PNG válida.'] },
            })
          : route.fulfill({ status: 201, json: { id: 15, nombre: 'Lazy' } });
      }
      return route.fulfill({ json: { results: [], count: 0, next: null } });
    });
    await page.goto('/acceso');
    await page.getByLabel('Correo electrónico', { exact: true }).fill('albergue@example.test');
    await page.getByLabel('Contraseña', { exact: true }).fill('prueba-local');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/\/albergue$/);
    await page
      .getByRole('region', { name: 'Accesos rápidos' })
      .getByRole('link', { name: 'Registrar mascota' })
      .click();
    const form = page.locator('#registrar-mascota');
    const vet = form.getByRole('region', { name: 'Ficha veterinaria' });
    const photoCard = form.getByRole('region', { name: 'Fotografía y herramientas' });
    await expect(photoCard.getByText('JPEG o PNG · Máximo 5 MB')).toBeVisible();
    expect((await photoCard.boundingBox()).y).toBeLessThan((await vet.boundingBox()).y);
    const records = vet.getByRole('region', { name: 'Registros clínicos' });
    const evidence = vet.getByRole('region', { name: 'Evidencias médicas' });
    await expect(vet.getByText('Sin registros', { exact: true })).toBeVisible();
    await expect(vet.getByRole('region', { name: 'Cuidados especiales' })).toBeVisible();
    await expect(vet.getByRole('region', { name: 'Certificados veterinarios' })).toHaveCount(0);
    await expect(vet.getByRole('region', { name: 'Alerta clínica' })).toBeVisible();
    const [recordsBox, evidenceBox] = await Promise.all([records.boundingBox(), evidence.boundingBox()]);
    if (viewport.columns > 1) expect(evidenceBox.x).toBeGreaterThan(recordsBox.x);
    else expect(evidenceBox.y).toBeGreaterThan(recordsBox.y);
    const cards = form.locator('.shelter-form-cards--pet');
    await expect(cards.getByRole('heading')).toHaveText([
      'Información básica',
      'Características físicas',
      'Comportamiento',
      'Su historia',
    ]);
    expect(
      await cards.evaluate(
        element => getComputedStyle(element).gridTemplateColumns.split(' ').length
      )
    ).toBe(viewport.columns);
    await expect(form).toHaveCSS('background-image', /fondo-formularios-albergue\.png/);
    const background = await page.request.get('/images/fondo-formularios-albergue.png');
    expect(background.ok()).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    const name = form.getByLabel('Nombre de la mascota');
    await name.focus();
    await page.keyboard.press('Tab');
    await expect(form.getByLabel('Especie')).toBeFocused();
    if (viewport.columns !== 2) {
      await form.getByLabel('Especie').blur();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: testInfo.outputPath('registrar-mascota.png'), fullPage: true });
    }

    await form.getByRole('button', { name: 'Registrar mascota', exact: true }).click();
    expect(attempts).toBe(0);
    await expect(name).toBeFocused();
    await page.getByLabel('Nombre de la mascota').fill('Lazy');
    await page.getByLabel('Sexo', { exact: true }).selectOption('HEMBRA');
    await page.getByLabel('Edad: años', { exact: true }).fill('1');
    await page.getByLabel('Edad: meses adicionales').fill('2');
    const photo = photoCard.getByLabel('Fotografía principal');
    await photo.focus();
    await expect(photoCard.locator('.pet-vet-dropzone')).toHaveCSS('outline-style', 'solid');
    await photo.setInputFiles({
      name: 'lazy.png',
      mimeType: 'image/png',
      buffer: Buffer.from('foto-invalida'),
    });
    await page.getByLabel('Edad: años', { exact: true }).fill('50');
    await form.getByRole('button', { name: 'Registrar mascota', exact: true }).click();
    await expect(form.getByText('La edad total no puede superar los 50 años.')).toBeVisible();
    await expect(form.getByLabel('Edad: meses adicionales')).toBeFocused();
    expect(attempts).toBe(0);
    await page.getByLabel('Edad: años', { exact: true }).fill('1');
    await page.getByRole('button', { name: 'Registrar mascota', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Fotografía: Usa una fotografía JPEG o PNG válida.'
    );
    await expect(page.getByLabel('Nombre de la mascota')).toHaveValue('Lazy');
    await expect(page.getByLabel('Edad: años', { exact: true })).toHaveValue('1');
    await expect(page.getByLabel('Edad: meses adicionales')).toHaveValue('2');
    await page.getByLabel('Edad: años', { exact: true }).fill('');
    await page.getByLabel('Edad: meses adicionales').fill('0');
    const evidenceInput = evidence.getByLabel('Evidencia de vacunación', { exact: true });
    await evidenceInput.focus();
    await expect(evidenceInput).toBeFocused();
    await expect(evidence.locator('.pet-vet-dropzone').first()).toHaveCSS('outline-style', 'solid');
    for (const [target, filename] of [[photo, 'lazy.png'], [evidenceInput, 'vacuna.png']]) {
      const dropped = await page.evaluateHandle(name => {
        const data = new DataTransfer();
        const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII='), char => char.charCodeAt(0));
        data.items.add(new File([bytes], name, { type: 'image/png' }));
        return data;
      }, filename);
      await target.dispatchEvent('drop', { dataTransfer: dropped });
      await dropped.dispose();
    }
    await expect(photoCard.getByRole('img', { name: 'Vista previa: fotografía principal' })).toBeVisible();
    await expect(evidence.getByRole('img', { name: 'Vista previa: evidencia de vacunación' })).toBeVisible();
    try {
      await form.evaluate(element => {
        element.requestSubmit();
        element.requestSubmit();
      });
      await expect.poll(() => attempts).toBe(2);
      await expect(form.getByRole('button', { name: 'Registrar mascota', exact: true })).toBeDisabled();
    } finally {
      releaseSave();
    }
    await expect(page.getByText('Mascota guardada.', { exact: true })).toBeVisible();
    expect(attempts).toBe(2);
  });
}
