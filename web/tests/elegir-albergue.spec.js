import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const fixturePath = process.env.PETLY_SHELTER_FIXTURES;
const fixture = fixturePath ? JSON.parse(readFileSync(fixturePath, 'utf8')) : null;
test.skip(!fixture, 'Requiere cuentas y registros de una base de prueba aislada.');

async function entrar(page, role) {
  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill(fixture.accounts[role].correo);
  await page.getByLabel('Contraseña', { exact: true }).fill(fixture.accounts[role].password);
  const entrar = page.getByRole('button', { name: 'Entrar', exact: true });
  const response = page.waitForResponse(res => res.url().endsWith('/api/auth/login') && res.request().method() === 'POST');
  await entrar.click();
  expect((await response).status()).toBe(200);
}

for (const [device, dimensions] of [
  ['escritorio', { viewport: { width: 1448, height: 1086 } }],
  ['móvil', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
]) {
  test.describe(device, () => {
    test.use(dimensions);

    test('inicia en el selector y abre el destino de cada albergue', async ({ page }, testInfo) => {
      await entrar(page, 'ADOPTANTE');
      await expect(page).toHaveURL('/adoptante/elegir-albergue');
      const cards = page.locator('.choose-shelter-card');
      await expect(cards.getByRole('heading')).toHaveText(['Patitas y Sonrisas', 'Refugio MisCorazones']);
      await expect(cards.nth(0)).toContainText(/13\s*mascotas disponibles/);
      await expect(cards.nth(0)).toContainText('1 reseña');
      await expect(cards.nth(1)).toContainText('Sin foto institucional');
      await expect(cards.nth(1)).toContainText('Sin reseñas');
      await expect.poll(() => cards.nth(0).locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath('selector.png'), fullPage: true });

      const patitas = page.getByRole('link', { name: 'Ver albergue Patitas y Sonrisas' });
      if (device === 'escritorio') {
        await page.getByRole('heading', { name: 'Albergues disponibles', exact: true }).focus();
        await page.keyboard.press('Tab');
        await expect(patitas).toBeFocused();
        await page.keyboard.press('Enter');
      } else {
        await patitas.tap();
      }
      await expect(page).toHaveURL(`/adoptante/albergue/${fixture.a}`);
      await expect(page.getByRole('heading', { name: 'Patitas y Sonrisas', exact: true })).toBeVisible();
      const banner = page.getByRole('region', { name: /Un hogar cambia su mundo/ });
      await expect(banner.getByRole('link', { name: 'Explorar mascotas' })).toHaveAttribute('href', '#catalogo');
      await expect.poll(() => banner.locator('img').first().evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath('catalogo-albergue-banner.png') });
      const nav = page.getByRole('navigation', { name: 'Navegación del adoptante' });
      if (device === 'móvil') await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
      await expect(nav.getByRole('link', { name: 'Mis solicitudes' })).toHaveAttribute('href', '/adoptante/solicitudes');
      await expect(nav.getByRole('link', { name: 'Explorar mascotas' })).toHaveAttribute('href', '/adoptante/catalogo');
      if (device === 'móvil') await page.keyboard.press('Escape');

      const results = page.getByRole('region', { name: 'Resultados de mascotas del albergue' });
      await expect(results.getByText('13 mascotas encontradas')).toBeVisible();
      const destacada = results.getByRole('region', { name: 'Mascota destacada' });
      const lista = results.getByRole('list', { name: 'Mascotas del albergue' });
      await expect(destacada.getByRole('heading', { name: 'Nube A 01', exact: true })).toBeVisible();
      await expect(destacada.getByRole('img', { name: 'Nube A 01' })).toHaveAttribute('src', /fixture-a\.png$/);
      await lista.getByRole('button', { name: 'Destacar a Nube A 02' }).click();
      await expect(destacada.getByRole('heading', { name: 'Nube A 02', exact: true })).toBeVisible();
      await results.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('catalogo-albergue-destacados.png') });
      await expect(results).not.toContainText(/Nube B|Reservada/);
      await expect(page.getByRole('link', { name: 'Cambiar albergue' })).toHaveCount(0);
      await page.getByLabel('Buscar mascota', { exact: true }).fill('Nube');
      await page.getByRole('button', { name: 'Buscar', exact: true }).click();
      await results.getByRole('link', { name: 'Siguiente', exact: true }).click();
      await expect(destacada.getByRole('heading', { name: 'Nube A 13' })).toBeVisible();
      await expect(lista.getByRole('button', { name: /^Destacar a / })).toHaveCount(1);
      const paginada = page.url();
      await page.reload();
      await expect(page).toHaveURL(paginada);
      await expect(destacada.getByRole('heading', { name: 'Nube A 13' })).toBeVisible();
      await results.getByRole('link', { name: 'Ver todas las mascotas' }).click();
      await expect(results.getByRole('article')).toHaveCount(1);
      await results.getByRole('link', { name: 'Volver a destacados' }).click();
      await expect(destacada.getByRole('heading', { name: 'Nube A 13' })).toBeVisible();

      await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
      await page.locator('#workspace-account-menu').getByRole('link', { name: 'Cambiar albergue', exact: true }).click();
      await expect(page).toHaveURL('/adoptante/elegir-albergue');
      await page.getByRole('link', { name: 'Ver albergue Refugio MisCorazones' }).click();
      await expect(page).toHaveURL('/adoptante/catalogo');
      await expect(page.getByRole('link', { name: 'Ver perros' })).toBeVisible();
      const originalTop = device === 'escritorio' ? (await nav.boundingBox()).y : null;
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
      const footer = page.getByRole('contentinfo');
      const ayuda = footer.getByRole('region', { name: 'Ayuda para adoptar' });
      await expect(footer).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(ayuda).toHaveCSS('background-color', 'rgba(232, 244, 235, 0.78)');
      await expect(ayuda.locator('article').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      if (device === 'móvil') await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
      const sections = nav.getByRole('link', { name: 'Mi perfil', exact: true });
      await expect(sections).toBeInViewport();
      if (device === 'móvil') await page.keyboard.press('Escape');
      else {
        await expect.poll(async () => Math.abs((await nav.boundingBox()).y - originalTop)).toBeLessThan(1);
        const originalHeight = page.viewportSize().height;
        await page.setViewportSize({ width: page.viewportSize().width, height: 540 });
        await expect.poll(() => nav.evaluate(node => node.scrollHeight - node.clientHeight)).toBeGreaterThan(0);
        await nav.evaluate(node => { node.scrollTop = node.scrollHeight; });
        await expect(sections).toBeInViewport();
        await page.setViewportSize({ width: page.viewportSize().width, height: originalHeight });
      }
      await ayuda.getByRole('heading', { name: 'Ayuda para adoptar' }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('ayuda-para-adoptar.png') });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.getByRole('link', { name: 'Cambiar albergue' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
      await page.locator('#workspace-account-menu').getByRole('link', { name: 'Cambiar albergue', exact: true }).click();
      await expect(page).toHaveURL('/adoptante/elegir-albergue');
      await page.goto('/adoptante/catalogo?search=Nube+B');
      await expect(page.getByRole('region', { name: 'Resultados de perros' })
        .getByRole('region', { name: 'Mascota destacada' })).toContainText('Nube B 01');

      await page.goto(`/adoptante/albergue/${fixture.b}`);
      await expect(banner).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Refugio MisCorazones', exact: true })).toBeVisible();
      await expect(destacada.getByRole('img', { name: 'Nube B 01' })).toHaveAttribute('src', /fixture-b\.png$/);
      await expect(results).not.toContainText('Nube A');
      await page.getByLabel('Buscar mascota', { exact: true }).fill('Nube B');
      await page.getByRole('button', { name: 'Buscar', exact: true }).click();
      await expect(destacada.getByRole('heading', { name: 'Nube B 01' })).toBeVisible();
      await results.getByRole('link', { name: 'Siguiente', exact: true }).click();
      await expect(destacada.getByRole('heading', { name: 'Nube B 13' })).toBeVisible();
      const segundaRuta = page.url();
      await page.reload();
      await expect(page).toHaveURL(segundaRuta);
      await expect(destacada.getByRole('img', { name: /^Nube B / })).toHaveAttribute('src', /fixture-b\.png$/);
      await expect(results).not.toContainText('Nube A');
    });
  });
}

for (const [role, path] of [['ADMIN', '/administracion'], ['ALBERGUE', '/albergue']]) {
  test(`${role} conserva su destino habitual`, async ({ page }) => {
    await entrar(page, role);
    await expect(page).toHaveURL(path);
    await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
    await expect(page.getByRole('link', { name: 'Cambiar albergue' })).toHaveCount(0);
  });
}
