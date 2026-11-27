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
    estado: 'Disponible',
    fotografiaUrl: null,
    compatibilidad: { porcentaje: 100, puntaje: 100, cobertura: 100, datosInsuficientes: false, mensaje: 'Perfil compatible.' },
  },
  {
    id: 7,
    nombre: 'Segundo puntaje',
    especie: 'Perro',
    tamano: 'Pequeño',
    edadMeses: 12,
    temperamento: 'Tranquilo',
    energia: 'Baja',
    descripcion: '',
    albergue: 'Hogar Petly',
    albergueId: 1,
    ubicacion: 'Lima',
    estado: 'Disponible',
    fotografiaUrl: null,
    compatibilidad: { porcentaje: 72, puntaje: 72, cobertura: 100, datosInsuficientes: false, mensaje: 'Perfil compatible.' },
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
  await page.route('http://localhost:8080/api/catalogo?**', route =>
    route.fulfill({ json: { items: pets, total: pets.length } })
  );

  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill('angie@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('password-de-prueba');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  const cards = page.locator('article.pet');
  await expect(cards).toHaveCount(3);
  await expect(cards.locator('h2')).toHaveText([
    'Mejor puntaje',
    'Segundo puntaje',
    'Datos incompletos',
  ]);
  await expect(cards.nth(2).getByText('Aún no disponible', { exact: true })).toBeVisible();
  await expect(cards.nth(2).getByText('Información insuficiente', { exact: true })).toBeVisible();
});

test('el catálogo restaura la búsqueda, actualiza en segundo plano y aísla la sesión', async ({ page }) => {
  let account = '7';
  let searches = 0;
  let optionRequests = 0;
  let failRefresh = false;
  let finishOptions;
  const optionsReady = new Promise(resolve => { finishOptions = resolve; });
  let finishSecondAccount;
  const secondAccountReady = new Promise(resolve => { finishSecondAccount = resolve; });
  const identity = () => ({ id: account, correo: `persona${account}@example.test`, rol: 'ADOPTANTE' });
  const pet = (name, id) => ({ ...pets[0], id, nombre: name, compatibilidad: null });

  await page.route('**/api/auth/login', route =>
    route.fulfill({ json: { token: 'token-sintetico', expiresIn: 3600, user: identity() } }));
  await page.route('**/api/auth/me', route => route.fulfill({ json: identity() }));
  await page.route('**/api/auth/logout', route => route.fulfill({ status: 204 }));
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
    searches++;
    if (failRefresh) {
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
  const card = page.locator('article.pet h2');
  await expect(card).toHaveText('Sin filtros');
  await expect(page.getByRole('combobox', { name: 'Especie' })).toBeDisabled();
  finishOptions();
  await expect(page.getByRole('combobox', { name: 'Especie' })).toBeEnabled();
  const initialOptions = optionRequests;
  await page.getByLabel('Buscar mascota o albergue').fill('nube');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(card).toHaveText('Filtrada uno');
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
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
  await expect(page.getByText('Cargando mascotas…')).toHaveCount(0);
  await page.locator('.catalog-results').getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByText('Catálogo temporalmente ocupado')).toHaveCount(0);
  await expect.poll(() => searches).toBe(initialSearches + 2);

  await page.getByRole('button', { name: 'Mi perfil', exact: true }).click();
  await page.getByRole('link', { name: /^Mi cuestionario/ }).click();
  await page.getByRole('textbox', { name: 'Describe tu vivienda' }).fill('Departamento');
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByText('Borrador guardado. Puedes continuar después.')).toBeVisible();
  expect(profile).toMatchObject({ vivienda: 'Departamento', finalizado: false });
  await page.locator('.workspace-header').getByRole('link', { name: 'Explorar mascotas', exact: true }).click();
  await expect(card).toHaveText('Filtrada dos');
  expect(searches).toBe(initialSearches + 3);
  await searchChip.click();
  await expect(card).toHaveText('Sin filtros');
  await expect(page.getByLabel('Buscar mascota o albergue')).toBeEmpty();
  await expect(page.getByRole('group', { name: 'Filtros aplicados' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Abrir menú de usuario' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/acceso$/);
  account = '8';
  await login();
  await expect(page.getByText('Cargando mascotas…')).toBeVisible();
  await expect(card).toHaveCount(0);
  finishSecondAccount();
  await expect(card).toHaveText('Resultado de segunda cuenta');
});
