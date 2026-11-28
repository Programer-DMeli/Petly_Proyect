import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: { detail: 'Sin fixture' } }));
  await page.route('**/api/auth/refresh', route => route.fulfill({ status: 401 }));
});

const pets = [
  {
    id: 4,
    nombre: 'Mejor puntaje',
    especie: 'Perro',
    tamano: 'Mediano',
    edadMeses: 24,
    temperamento: 'Sociable',
    energia: 'Media',
    descripcion: '',
    albergue: 'Hogar Petly',
    albergueId: 1,
    ubicacion: 'Lima',
    estado: 'Adoptado',
    fotografiaUrl: 'http://localhost:5173/images/acceso/perro.webp',
    compatibilidad: { porcentaje: 100, puntaje: 100, cobertura: 100, datosInsuficientes: false, mensaje: '' },
  },
  {
    id: 7,
    nombre: 'Segundo puntaje',
    especie: 'Perro',
    tamano: 'Pequeño',
    edadMeses: 12,
    temperamento: 'Tranquilo',
    energia: 'Baja',
    descripcion: 'Un compañero tranquilo.',
    albergue: 'Hogar Petly',
    albergueId: 1,
    ubicacion: 'Lima',
    estado: 'Disponible',
    fotografiaUrl: 'http://localhost:5173/images/acceso/perro.webp',
    fotografiasAdicionales: ['http://localhost:5173/images/mascotas-portada.webp'],
    raza: 'Mestizo',
    sexo: 'Macho',
    saludConfirmada: true,
    compatibilidad: {
      porcentaje: 72, puntaje: 72, cobertura: 100, datosInsuficientes: false, mensaje: '',
      versionReglas: 'petly-compat-v1',
      criterios: [{
        id: 'vivienda', nombre: 'Vivienda', peso: 30, aporte: 30,
        explicacion: 'Compara la vivienda con el tamaño de la mascota.',
      }],
    },
  },
  {
    id: 9,
    nombre: 'Datos incompletos',
    especie: 'Gato',
    tamano: 'Por evaluar',
    edadMeses: null,
    temperamento: 'Por evaluar',
    energia: 'Por evaluar',
    descripcion: '',
    albergue: 'Hogar Petly',
    albergueId: 1,
    ubicacion: 'Lima',
    estado: 'Disponible',
    fotografiaUrl: null,
    compatibilidad: { porcentaje: null, puntaje: null, cobertura: 0, datosInsuficientes: true, mensaje: 'Información insuficiente' },
  },
];

test('el catálogo React conserva el orden recibido y marca compatibilidad incompleta', async ({ page }) => {
  await page.route('http://localhost:8080/api/perfil/favoritos', route => route.fulfill({ json: [] }));
  await page.route('http://localhost:8080/api/auth/login', route =>
    route.fulfill({ json: { token: 'token-de-prueba', expiresIn: 3600, user: { id: '7', correo: 'angie@example.com', rol: 'ADOPTANTE' } } })
  );
  await page.route('http://localhost:8080/api/auth/me', route =>
    route.fulfill({ json: { id: '7', correo: 'angie@example.com', rol: 'ADOPTANTE' } })
  );
  await page.route('http://localhost:8080/api/catalogo/opciones', route =>
    route.fulfill({ json: { especies: ['Perro', 'Gato'], tamanos: ['Mediano'], temperamentos: ['Sociable'] } })
  );
  await page.route('http://localhost:8080/api/catalogo?**', route => {
    const species = new URL(route.request().url()).searchParams.get('especie');
    const items = pets.filter(pet => pet.especie === species);
    return route.fulfill({ json: { items, total: items.length } });
  });

  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill('angie@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('password-de-prueba');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  const dogs = page.getByRole('region', { name: 'Resultados de perros' });
  const cats = page.getByRole('region', { name: 'Resultados de gatos' });
  const dogCards = dogs.locator('article.pet');
  await expect(dogs).toBeVisible();
  await page.route('**/api/auth/refresh', route => route.fulfill({
    json: { token: 'token-de-prueba', expiresIn: 3600, user: { id: '7', correo: 'angie@example.com', rol: 'ADOPTANTE' } },
  }));
  await page.goto('/adoptante/catalogo?especie=Perro&vista=todos');
  await expect(dogCards).toHaveCount(2);
  await expect(dogCards.locator('h2')).toHaveText([
    'Mejor puntaje',
    'Segundo puntaje',
  ]);
  await page.goto('/adoptante/catalogo?especie=Gato&vista=todos');
  await expect(cats.locator('article.pet h2')).toHaveText(['Datos incompletos']);
  await expect(cats.getByText('Información insuficiente', { exact: true })).toBeVisible();
});

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`las tarjetas de especie filtran y mantienen el diseño a ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    if (viewport.width < 640) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/perfil/favoritos', route => route.fulfill({ json: [] }));
    await page.route('**/api/auth/login', route => route.fulfill({
      json: { token: 'token-de-prueba', expiresIn: 3600, user: { id: '7', correo: 'prueba@example.test', rol: 'ADOPTANTE' } },
    }));
    await page.route('**/api/auth/me', route => route.fulfill({
      json: { id: '7', correo: 'prueba@example.test', rol: 'ADOPTANTE' },
    }));
    await page.route('**/api/catalogo/opciones', route => route.fulfill({
      json: { especies: ['Perro', 'Gato'], tamanos: ['Mediano'], temperamentos: [] },
    }));
    const requests = [];
    await page.route('**/api/catalogo?**', route => {
      const params = new URL(route.request().url()).searchParams;
      requests.push(Object.fromEntries(params));
      const especie = params.get('especie');
      const search = params.get('search')?.toLowerCase();
      const items = pets.filter(pet =>
        (!especie || pet.especie === especie) &&
        (!search || pet.nombre.toLowerCase().includes(search) || pet.albergue.toLowerCase().includes(search))
      );
      const total = especie === 'Perro' && search === 'hogar petly' ? 24 : items.length;
      return route.fulfill({ json: { items, total } });
    });

    await page.goto('/acceso');
    await page.getByLabel('Correo electrónico', { exact: true }).fill('prueba@example.test');
    await page.getByLabel('Contraseña', { exact: true }).fill('password-de-prueba');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();

    const cats = page.getByRole('link', { name: 'Ver gatos' });
    const dogs = page.getByRole('link', { name: 'Ver perros' });
    const results = page.getByRole('region', { name: 'Resultados de perros' });
    const catResults = page.getByRole('region', { name: 'Resultados de gatos' });
    const catHero = catResults.getByRole('region', { name: 'Mascota destacada' });
    const hero = results.getByRole('region', { name: 'Mascota destacada' });
    const filters = page.locator('.catalog-filters');
    await expect(dogs).toBeVisible();
    await expect(catHero.getByRole('heading', { name: 'Datos incompletos' })).toBeVisible();
    await expect(hero.getByRole('heading', { name: 'Segundo puntaje' })).toBeVisible();
    const carousels = page.getByRole('list', { name: 'Mascotas de la especie seleccionada' });
    await expect(carousels).toHaveCount(2);
    await expect(carousels.getByText('Solicitar adopción', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Ver todos', exact: true })).toHaveCount(0);
    await expect(catHero.getByText('Sin calcular', { exact: true })).toBeVisible();
    await expect(hero.locator('.catalog-featured__compat').getByText('72%', { exact: true })).toBeVisible();
    await expect(page.locator('article.pet')).toHaveCount(0);
    expect(requests.map(request => request.especie).sort()).toEqual(['Gato', 'Perro']);
    await dogs.click();
    await expect(page).toHaveURL(/\/adoptante\/catalogo\?especie=Perro$/);
    await expect(results.getByText('2 mascotas encontradas')).toBeVisible();
    await expect(results).toBeFocused();
    await expect(catHero).toBeVisible();
    await expect(page.getByText('Filtros activos', { exact: true })).toHaveCount(0);
    expect(requests).toHaveLength(2);
    const speciesCards = page.getByRole('group', { name: 'Explorar por especie' });
    const topCarousel = page.getByRole('region', { name: 'Un hogar cambia su mundo. Y también el tuyo.' });
    const [catBox, dogBox, filterBox, resultBox, cardsBox, topCarouselBox] = await Promise.all([
      cats.boundingBox(), dogs.boundingBox(), filters.boundingBox(), catResults.boundingBox(),
      speciesCards.boundingBox(), topCarousel.boundingBox(),
    ]);
    expect(cardsBox.x).toBeCloseTo(filterBox.x);
    expect(cardsBox.width).toBeCloseTo(filterBox.width);
    expect(cardsBox.x).toBeGreaterThanOrEqual(topCarouselBox.x);
    expect(cardsBox.x + cardsBox.width).toBeLessThanOrEqual(topCarouselBox.x + topCarouselBox.width);
    expect(catBox.y + catBox.height).toBeLessThan(resultBox.y);
    expect(dogBox.y + dogBox.height).toBeLessThan(filterBox.y);
    expect(filterBox.y + filterBox.height).toBeLessThan(resultBox.y);
    if (viewport.width > 640) {
      expect(catBox.y).toBeCloseTo(dogBox.y);
      expect(catBox.x + catBox.width).toBeLessThan(dogBox.x);
    } else {
      expect(catBox.x).toBeCloseTo(dogBox.x);
      expect(catBox.y + catBox.height).toBeLessThan(dogBox.y);
      await filters.locator('summary').click();
    }
    const [speciesBox, sizeBox, maxAgeBox] = await Promise.all([
      filters.getByLabel('Especie', { exact: true }).boundingBox(),
      filters.getByLabel('Tamaño', { exact: true }).boundingBox(),
      filters.getByLabel('Edad máxima (meses)').boundingBox(),
    ]);
    expect(speciesBox.x + speciesBox.width).toBeLessThan(sizeBox.x);
    expect(speciesBox.y + speciesBox.height).toBeCloseTo(sizeBox.y + sizeBox.height);
    if (viewport.width > 640) {
      expect(maxAgeBox.y + maxAgeBox.height).toBeCloseTo(speciesBox.y + speciesBox.height);
    } else {
      expect(maxAgeBox.y).toBeGreaterThan(sizeBox.y + sizeBox.height);
    }
    for (const card of [cats, dogs]) {
      await expect.poll(() => card.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    }

    await page.getByLabel('Buscar mascota o albergue').fill('Hogar Petly');
    await filters.getByRole('button', { name: 'Buscar', exact: true }).click();
    await page.route('**/api/auth/refresh', route => route.fulfill({
      json: { token: 'token-de-prueba', expiresIn: 3600, user: { id: '7', correo: 'prueba@example.test', rol: 'ADOPTANTE' } },
    }));
    await page.goto('/adoptante/catalogo?search=Hogar+Petly&especie=Perro&vista=todos');
    await expect(page.getByText('Página 1 de 2')).toBeVisible();
    await results.getByRole('link', { name: 'Siguiente', exact: true }).click();
    await expect(page.getByText('Página 2 de 2')).toBeVisible();
    const requestsBeforeNavigation = requests.length;

    if (viewport.width > 640) {
      await cats.click({ position: { x: 24, y: 24 } });
    } else {
      await cats.focus();
      await page.keyboard.press('Enter');
    }
    await expect(catResults).toBeFocused();
    await expect(catResults.getByText('1 mascota encontrada')).toBeVisible();
    await expect(catResults).toBeInViewport();
    await expect(page).toHaveURL(/\/adoptante\/catalogo\?search=Hogar\+Petly&especie=Gato$/);
    await expect(catHero.getByRole('heading', { name: 'Datos incompletos' })).toBeVisible();
    await expect(page.getByLabel('Especie', { exact: true })).toHaveValue('Gato');
    await expect(cats).toHaveAttribute('aria-current', 'true');
    expect(requests).toHaveLength(requestsBeforeNavigation);
    expect(requests).toContainEqual(expect.objectContaining({ especie: 'Gato', page: '1', search: 'Hogar Petly' }));

    if (viewport.width > 640) {
      await cats.focus();
      await page.keyboard.press('Tab');
      await expect(dogs).toBeFocused();
      await page.keyboard.press('Enter');
    } else {
      await dogs.click({ position: { x: 24, y: 24 } });
    }
    await expect(results).toBeFocused();
    await expect(results.getByText('24 mascotas encontradas')).toBeVisible();
    await expect(results).toBeInViewport();
    await expect(page).toHaveURL(/\/adoptante\/catalogo\?search=Hogar\+Petly&especie=Perro$/);
    await expect(hero.getByRole('heading', { name: 'Segundo puntaje' })).toBeVisible();
    await expect(hero.getByText('Sano', { exact: true })).toBeVisible();
    await expect(hero.getByRole('list', { name: 'Características' }).getByText('Macho', { exact: true })).toBeVisible();
    await expect(hero.getByRole('link', { name: 'Solicitar adopción' })).toHaveAttribute('href', '/adoptante/catalogo/7/solicitud');
    const conocerme = hero.getByRole('button', { name: 'Conocerme', exact: true });
    const catalogUrl = page.url();
    await conocerme.press('Enter');
    const reverse = hero.getByRole('heading', { name: 'Más sobre Segundo puntaje' });
    await expect(reverse).toBeFocused();
    await expect(hero.getByRole('link', { name: 'Solicitar adopción de Segundo puntaje' }))
      .toHaveAttribute('href', '/adoptante/catalogo/7/solicitud');
    const ficha = hero.getByRole('region', { name: 'Información de la mascota' });
    await expect(ficha.getByText('Mestizo', { exact: true })).toBeVisible();
    await expect(ficha.getByRole('heading', { name: 'Hogar Petly' })).toBeVisible();
    const compatibilidad = ficha.getByRole('region', { name: '¿Cómo se calcula tu compatibilidad?' });
    await expect(compatibilidad.getByText('72%', { exact: true })).toBeVisible();
    await expect(compatibilidad.getByText('100%', { exact: true })).toBeVisible();
    await expect(compatibilidad.getByRole('list', { name: 'Criterios de compatibilidad' }))
      .toContainText('Aporta 30.00 puntos');
    await expect(compatibilidad.getByText('Reglas: petly-compat-v1')).toBeVisible();
    await expect(ficha.getByRole('button', { name: 'Consultar o reintentar consejos IA' })).toBeVisible();
    const acciones = ficha.locator('.pet-full-profile__action');
    const elegir = acciones.locator('summary');
    await expect(elegir).toHaveText('Elegir una acción');
    await expect(acciones.getByRole('link')).toHaveCount(0);
    await elegir.press('Enter');
    await expect(acciones.getByRole('link')).toHaveText([
      'Llenar formulario de adopción', 'Escribir al albergue', 'Administrar autorizaciones de mi perfil',
    ]);
    await expect(acciones.getByRole('link', { name: 'Llenar formulario de adopción' }))
      .toHaveAttribute('href', '/adoptante/catalogo/7/solicitud');
    const conversacion = acciones.getByRole('link', { name: 'Escribir al albergue' });
    await expect(conversacion).toHaveAttribute('href', '/adoptante/mensajes?albergue=1');
    await conversacion.scrollIntoViewIfNeeded();
    await expect.poll(() => ficha.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await expect(acciones.getByRole('link', { name: 'Administrar autorizaciones de mi perfil' }))
      .toHaveAttribute('href', '/adoptante/autorizaciones');
    await elegir.click();
    await expect(acciones.getByRole('link')).toHaveCount(0);
    await expect(hero.getByRole('link', { name: 'Ver ficha completa' })).toHaveCount(0);
    await expect(page).toHaveURL(catalogUrl);
    if (viewport.width < 640) {
      await expect(hero.locator('.catalog-featured__flip-inner')).toHaveCSS('transform', 'none');
    }
    await reverse.press('Escape');
    await expect(conocerme).toBeFocused();
    await conocerme.click();
    await hero.getByRole('button', { name: 'Volver a la ficha' }).click();
    await expect(conocerme).toBeFocused();
    await hero.getByRole('button', { name: 'Foto siguiente' }).click();
    await expect(hero.getByRole('img')).toHaveAttribute('src', /mascotas-portada/);
    await conocerme.click();
    await expect(reverse).toBeFocused();
    await results.getByRole('button', { name: 'Destacar a Mejor puntaje' }).press('Space');
    await expect(hero.getByRole('heading', { name: 'Mejor puntaje' })).toBeVisible();
    await expect(conocerme).toHaveAttribute('aria-expanded', 'false');
    const percentage = hero.locator('.catalog-featured__compat').getByText('100%', { exact: true });
    await expect(percentage).toBeVisible();
    const fit = await percentage.evaluate(node => {
      const ring = node.getBoundingClientRect();
      const contents = document.createRange();
      contents.selectNodeContents(node);
      const text = contents.getBoundingClientRect();
      return { widthRatio: text.width / ring.width, offset: text.x + text.width / 2 - ring.x - ring.width / 2 };
    });
    expect(fit.widthRatio).toBeLessThan(0.75);
    expect(Math.abs(fit.offset)).toBeLessThan(1);
    await expect(hero.getByRole('img')).toHaveAttribute('src', /perro\.webp$/);
    await expect(hero.getByRole('button', { name: 'Foto siguiente' })).toHaveCount(0);
    await expect(hero.getByRole('link', { name: 'Solicitar adopción' })).toHaveCount(0);
    await expect(hero.getByRole('button', { name: 'Solicitar adopción de Mejor puntaje (Adoptado)' })).toBeDisabled();
    await expect(hero.getByText('Sano', { exact: true })).toHaveCount(0);
    await expect(results.getByRole('button', { name: 'Destacar a Mejor puntaje' })).toHaveAttribute('aria-pressed', 'true');
    await page.route('**/api/perfil/favoritos/7', route => route.fulfill({ status: 204 }));
    await results.getByRole('button', { name: 'Guardar Segundo puntaje en favoritos' }).click();
    await expect(results.getByRole('button', { name: 'Quitar Segundo puntaje de favoritos' })).toHaveAttribute('aria-pressed', 'true');
    await expect(hero.getByRole('heading', { name: 'Mejor puntaje' })).toBeVisible();

    const [media, sheet] = await Promise.all([
      hero.locator('.catalog-featured__media').boundingBox(),
      hero.locator('.catalog-featured__flip').boundingBox(),
    ]);
    if (viewport.width > 640) {
      expect(media.x + media.width).toBeLessThan(sheet.x);
      expect(media.y).toBeCloseTo(sheet.y);
    } else {
      expect(media.x).toBeCloseTo(sheet.x);
      expect(media.y + media.height).toBeLessThan(sheet.y);
    }
    await expect(page.getByLabel('Especie', { exact: true })).toHaveValue('Perro');
    await expect(dogs).toHaveAttribute('aria-current', 'true');
    expect(requests).toHaveLength(requestsBeforeNavigation);

    await page.goto('/adoptante/catalogo?search=Hogar+Petly&especie=Perro&vista=todos');
    await expect(page).toHaveURL(/[?&]vista=todos$/);
    await expect(results.locator('article.pet h2')).toHaveText(['Mejor puntaje', 'Segundo puntaje']);
    const grid = results.locator('.pet-card-grid');
    await expect(grid.getByRole('button', { name: 'Solicitar adopción de Mejor puntaje (Adoptado)' })).toBeDisabled();
    await expect(grid.getByRole('link', { name: 'Solicitar adopción de Segundo puntaje' }))
      .toHaveAttribute('href', '/adoptante/catalogo/7/solicitud');
    await expect(page.getByText('Página 1 de 2')).toBeVisible();

    await page.goBack();
    await expect(hero).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/[?&]especie=Gato$/);
    await expect(catHero.getByRole('heading', { name: 'Datos incompletos' })).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/[?&]especie=Perro$/);
    await page.reload();
    await expect(results.getByText('24 mascotas encontradas')).toBeVisible();
    if (viewport.width <= 640 && !await filters.getByLabel('Especie', { exact: true }).isVisible()) {
      await filters.locator('summary').click();
    }
    await expect(page.getByLabel('Especie', { exact: true })).toHaveValue('Perro');
    await results.getByRole('button', { name: 'Destacar a Mejor puntaje' }).click();
    const search = filters.getByLabel('Buscar mascota o albergue');
    await search.fill('Segundo puntaje');
    await filters.getByRole('button', { name: 'Buscar', exact: true }).click();
    await expect(hero.getByRole('heading', { name: 'Segundo puntaje' })).toBeVisible();
    await expect(results.getByText('1 mascota encontrada')).toBeVisible();
    await search.fill('Sin coincidencias');
    await filters.getByRole('button', { name: 'Buscar', exact: true }).click();
    await expect(results.getByRole('heading', { name: 'Sigamos buscando' })).toBeVisible();
    await expect(hero).toHaveCount(0);
  });
}

test('el catálogo restaura la búsqueda, actualiza en segundo plano y aísla la sesión', async ({ page }) => {
  let account = '7';
  let authenticated = false;
  let searches = 0;
  let optionRequests = 0;
  let failRefresh = false;
  let finishOptions;
  const optionsReady = new Promise(resolve => { finishOptions = resolve; });
  let finishSecondAccount;
  const secondAccountReady = new Promise(resolve => { finishSecondAccount = resolve; });
  const identity = () => ({ id: account, correo: `persona${account}@example.test`, rol: 'ADOPTANTE' });
  const pet = (name, id) => ({ ...pets[0], id, nombre: name, compatibilidad: null });

  const session = () => ({ token: 'token-sintetico', expiresIn: 3600, user: identity() });
  await page.route('**/api/auth/login', route => {
    authenticated = true;
    return route.fulfill({ json: session() });
  });
  await page.route('**/api/auth/refresh', route => authenticated
    ? route.fulfill({ json: session() })
    : route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/auth/me', route => route.fulfill({ json: identity() }));
  await page.route('**/api/auth/logout', route => {
    authenticated = false;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/perfil/favoritos', route => route.fulfill({ json: [] }));
  await page.route('**/api/catalogo/opciones', async route => {
    optionRequests++;
    await optionsReady;
    await route.fulfill({ json: { especies: ['Perro'], tamanos: [], temperamentos: [] } });
  });
  let profile = { vivienda: 'Casa', horasFuera: 3, presupuesto: 150, tieneNinos: false, tieneOtrasMascotas: false, finalizado: false };
  await page.route('**/api/perfil', route => {
    if (route.request().method() === 'PATCH') profile = route.request().postDataJSON();
    return route.fulfill({ json: profile });
  });
  await page.route('**/api/asistente/cuestionario/guia', route => route.fulfill({ json: [] }));
  await page.route('**/api/catalogo/41', route => route.fulfill({ json: pet('Filtrada dos', 41) }));
  await page.route('**/api/catalogo?**', async route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('especie') === 'Gato') {
      if (account === '8') await secondAccountReady;
      return route.fulfill({ json: { items: [], total: 0 } });
    }
    searches++;
    if (failRefresh && params.get('page') === '2') {
      failRefresh = false;
      return route.fulfill({ status: 503, json: { detail: 'Catálogo temporalmente ocupado' } });
    }
    if (account === '8') {
      await secondAccountReady;
      return route.fulfill({ json: { items: [pet('Resultado de segunda cuenta', 80)], total: 1 } });
    }
    const name = params.get('search') === 'nube'
      ? (params.get('page') === '2' ? 'Filtrada dos' : 'Filtrada uno') : 'Sin filtros';
    return route.fulfill({ json: { items: [pet(name, 41)], total: 24 } });
  });
  async function login() {
    await page.getByLabel('Correo electrónico', { exact: true }).fill(identity().correo);
    await page.getByLabel('Contraseña', { exact: true }).fill('password-de-prueba');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  }

  await page.goto('/acceso');
  await login();
  const dogs = page.getByRole('region', { name: 'Resultados de perros' });
  const card = dogs.locator('article.pet h2');
  await expect(dogs.getByRole('heading', { name: 'Sin filtros' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Especie' })).toBeDisabled();
  finishOptions();
  await expect(page.getByRole('combobox', { name: 'Especie' })).toBeEnabled();
  await page.getByLabel('Buscar mascota o albergue').fill('nube');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(dogs.getByRole('heading', { name: 'Filtrada uno' })).toBeVisible();
  await page.goto('/adoptante/catalogo?search=nube&especie=Perro&vista=todos');
  await expect(page.getByRole('combobox', { name: 'Especie' })).toBeEnabled();
  const initialOptions = optionRequests;
  await dogs.getByRole('link', { name: 'Siguiente', exact: true }).click();
  await expect(card).toHaveText('Filtrada dos');
  expect(optionRequests).toBe(initialOptions);

  const initialSearches = searches;
  await page.getByRole('link', { name: 'Ver detalle de Filtrada dos' }).click();
  await expect(page.getByRole('heading', { name: 'Filtrada dos' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver al catálogo' }).click();
  await expect(card).toHaveText('Filtrada dos');
  await expect(page.getByText('Página 2 de 2')).toBeVisible();
  const searchChip = page.getByRole('button', { name: 'Quitar filtro: Búsqueda: nube' });
  await expect(searchChip).toBeVisible();
  expect(searches).toBe(initialSearches);

  await page.clock.setFixedTime(await page.evaluate(() => Date.now() + 61_000));
  failRefresh = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('Catálogo temporalmente ocupado')).toBeVisible();
  await expect(card).toHaveText('Filtrada dos');
  await expect(dogs.getByText('Cargando mascotas…')).toHaveCount(0);
  await dogs.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByText('Catálogo temporalmente ocupado')).toHaveCount(0);
  await expect.poll(() => searches).toBe(initialSearches + 3);

  await page.getByRole('button', { name: 'Mi perfil', exact: true }).click();
  await page.getByRole('link', { name: /^Mi cuestionario/ }).click();
  await page.getByRole('textbox', { name: 'Describe tu vivienda' }).fill('Departamento');
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByText('Borrador guardado. Puedes continuar después.')).toBeVisible();
  expect(profile).toMatchObject({ vivienda: 'Departamento', finalizado: false });
  await page.locator('.workspace-header').getByRole('link', { name: 'Explorar mascotas', exact: true }).click();
  await expect(card).toHaveText('Filtrada dos');
  await expect.poll(() => searches).toBe(initialSearches + 5);
  await searchChip.click();
  await expect(card).toHaveText('Sin filtros');
  await expect(page.getByLabel('Buscar mascota o albergue')).toBeEmpty();
  await expect(page.getByRole('group', { name: 'Filtros aplicados' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/acceso$/);
  account = '8';
  await login();
  await expect(dogs.getByText('Cargando mascotas…')).toBeVisible();
  await expect(card).toHaveCount(0);
  finishSecondAccount();
  await expect(dogs.getByRole('heading', { name: 'Resultado de segunda cuenta' })).toBeVisible();
});
