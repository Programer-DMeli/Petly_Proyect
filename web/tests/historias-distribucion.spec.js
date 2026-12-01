import { test, expect } from '@playwright/test';

for (const cantidad of [0, 1, 2, 3, 4, 5, 6]) {
  for (const viewport of [{ name: 'escritorio', width: 1440, height: 900 }, { name: 'tablet', width: 800, height: 900 }, { name: 'movil', width: 390, height: 844 }]) {
    test(`${cantidad} historias en ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.route('**/api/**', async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/auth/refresh') return route.fulfill({ status: 401, json: {} });
        if (path === '/api/contratos/casos-exito/publicados/') return route.fulfill({ json: {
          results: Array.from({ length: cantidad }, (_, i) => ({ id: i + 1, albergue_id: 1, mascota_nombre: `Mascota ${i + 1}`, albergue_nombre: 'Refugio de prueba', historia: 'Una familia encontró un nuevo compañero.', publicado_en: '2026-11-30T12:00:00Z', fotos: [{ id: i + 1, descarga_url: '/imagen-no-disponible.jpg', mime_type: 'image/jpeg' }] })), next: null,
        } });
        if (path.includes('/interacciones')) return route.fulfill({ json: { caso_id: 1, total_me_gusta: 0, me_gusta_usuario: false, total_comentarios: 0, comentarios: [] } });
        return route.fulfill({ json: [] });
      });
      await page.goto('/historias-exito');
      const cards = page.locator('.success-story-post');
      await expect(cards).toHaveCount(cantidad);
      if (!cantidad) await expect(page.getByText('Las grandes historias están por comenzar')).toBeVisible();
      if (cantidad) {
        await expect(cards.first().getByText('Fotografía no disponible')).toBeVisible();
        const boxes = await cards.evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width }; }));
        const grid = await page.locator('.success-stories-grid').boundingBox();
        expect(grid).not.toBeNull();
        const lastY = boxes[boxes.length - 1].y;
        const last = boxes.filter(box => Math.abs(box.y - lastY) < 2);
        const midpoint = (last[0].x + last[last.length - 1].x + last[last.length - 1].width) / 2;
        expect(Math.abs(midpoint - (grid.x + grid.width / 2))).toBeLessThan(3);
        const photo = await cards.first().locator('.success-story-post__photo').boundingBox();
        const caption = await cards.first().locator('.success-story-post__caption').boundingBox();
        if (Math.abs(photo.y - caption.y) < 5) expect(photo.x + photo.width).toBeLessThanOrEqual(caption.x);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.locator('.success-stories-content').screenshot({ path: `../test-results/historias-${cantidad}-${viewport.name}.png` });
    });
  }
}
