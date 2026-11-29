import { test, expect } from '@playwright/test';
const profile = { vivienda:'Casa',horasFuera:3,presupuesto:300,tieneNinos:false,tieneOtrasMascotas:false,finalizado:true };
const criteria = ['Vivienda','Rutina','Convivencia'].map((nombre,i) => ({ id:nombre.toLowerCase(),nombre,peso:i?35:30,puntaje:100,aporte:i?35:30,explicacion:`Datos de ${nombre} registrados.` }));
const pet = { id:1,nombre:'Mascota Sprint 2',especie:'Perro',tamano:'Grande',edadMeses:24,temperamento:'Sociable',energia:'Alta',descripcion:'Pelaje marrón.',albergue:'Refugio de prueba',albergueId:1,ubicacion:'Lima',estado:'Disponible',fotografiaUrl:null,compatibilidad:{porcentaje:100,puntaje:100,cobertura:100,datosInsuficientes:false,mensaje:'Orientativo; el albergue decide.',versionReglas:'petly-compat-v1',criterios:criteria} };
async function login(page,role,handle) {
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const send=json=>route.fulfill({json});
  if(path==='/api/auth/refresh')return route.fulfill({status:401});
  if(path==='/api/auth/login')return send({token:'token-simulado',expiresIn:3600,user:{id:'7',correo:'sprint@example.test',rol:role}});
  if(path==='/api/auth/me')return send({id:'7',correo:'sprint@example.test',rol:role});
  if(await handle(route,path))return;
  if(path==='/api/perfil/favoritos'||path==='/api/autorizaciones'||path==='/api/albergues/cuentas-disponibles/')return send([]);
  if(path==='/api/asistente/preguntas-frecuentes')return send([]);
  if(path==='/api/catalogo/opciones')return send({especies:['Perro'],tamanos:['Grande'],temperamentos:['Sociable']});
  if(path==='/api/catalogo')return send({items:[pet],total:1,page:1,pageSize:12});
  if(path==='/api/albergues/mi-perfil/')return send({id:1,nombre:'Refugio',direccion:'Lima',telefono:'999111222',email:'test@example.test',infraestructura:[],activo:true});
  return send({results:[],count:0,next:null});
 });
 await page.goto('/acceso');
 await page.getByLabel('Correo electrónico',{exact:true}).fill('sprint@example.test');
 await page.getByLabel('Contraseña',{exact:true}).fill('password-prueba');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await expect(page).not.toHaveURL(/acceso/);
}
async function nav(page,path) { await page.evaluate(path=>{history.pushState({},'',path);window.dispatchEvent(new PopStateEvent('popstate'));},path); }

test('Simulada: desglose, reintento IA sin cambiar puntaje y recálculo tras guardar perfil',async({page})=>{
 let current={...profile},calls=0;
 await login(page,'ADOPTANTE',async(route,path)=>{
  const score=current.vivienda==='Casa'?100:88;
  const animal={...pet,compatibilidad:{...pet.compatibilidad,porcentaje:score,puntaje:score}};
  let result;
  if(path==='/api/catalogo')result={items:[animal],total:1,page:1,pageSize:12};
  else if(path==='/api/catalogo/1')result=animal;
  else if(path==='/api/perfil') {if(route.request().method()==='PATCH')current=route.request().postDataJSON();result=current;}
  else if(path.endsWith('/explicacion')) {calls++;result=calls===1?{estado:'NO_DISPONIBLE',explicacion:'Puedes reintentar.',recomendaciones:[]}:{estado:'DISPONIBLE',explicacion:'Consejo complementario.',recomendaciones:['Coordina paseos.']};}
  else return false;
  await route.fulfill({json:result});return true;
 });
 await nav(page,'/adoptante/catalogo?especie=Perro&vista=todos');
 await page.getByRole('link',{name:'Ver detalle de Mascota Sprint 2',exact:true}).click();
 const detail=page.getByRole('region',{name:'¿Cómo se calcula tu compatibilidad?'});
 await expect(detail.getByText('Puntaje',{exact:true}).locator('..').getByText('100%',{exact:true})).toBeVisible();
 for(const name of ['Vivienda','Rutina','Convivencia'])await expect(detail.getByText(name,{exact:true})).toBeVisible();
 await expect(detail.getByText(/petly-compat-v1/)).toBeVisible();
 await page.getByRole('button',{name:'Consultar o reintentar consejos IA'}).click();
 await expect(page.getByText('IA no disponible',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Consultar o reintentar consejos IA'}).click();
 await expect(page.getByText('Coordina paseos.')).toBeVisible();
 await expect(detail.getByText('Puntaje',{exact:true}).locator('..').getByText('100%',{exact:true})).toBeVisible();
 await nav(page,'/adoptante/cuestionario');
 await page.getByRole('button',{name:'Revisar mis respuestas',exact:true}).click();
 await page.getByRole('textbox',{name:'Describe tu vivienda',exact:true}).fill('Departamento');
 await page.getByRole('button',{name:'Guardar borrador',exact:true}).click();
 await expect(page.getByText('Borrador guardado. Puedes continuar después.', { exact: true })).toBeVisible();
 for (let step = 1; step < 5; step++) {
  await page.getByRole('button',{name:'Siguiente',exact:true}).click();
 }
 await page.getByRole('button',{name:'Finalizar cuestionario',exact:true}).click();
 const celebration = page.getByRole('dialog', { name: '¡Felicidades, completaste este paso!' });
 await expect(celebration).toContainText('Terminaste el paso «Mi cuestionario».');
 await page.keyboard.press('Escape');
 await expect(page.getByRole('heading',{name:'¡Cuestionario completado!',exact:true})).toBeVisible();
 await nav(page,'/adoptante/catalogo?especie=Perro&vista=todos');
 await expect(page.getByText('88% compatible',{exact:true})).toBeVisible();
});

for (const width of [1440, 390]) {
 test('Simulada: ADMIN valida suma de pesos y recupera versión guardada a ' + width + 'px', async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  let rules = { pesos: { vivienda: 30, rutina: 35, convivencia: 35 }, versionReglas: 'petly-compat-v1' };
  const cambios = [];
  await login(page, 'ADMIN', async (route, path) => {
   if (path !== '/api/admin/compatibilidad/reglas') return false;
   if (route.request().method() === 'PUT') {
    cambios.push(route.request().postDataJSON());
    rules = { ...cambios.at(-1), versionReglas: 'petly-compat-v2' };
   }
   await route.fulfill({ json: rules });
   return true;
  });
  const abrirReglas = async () => {
   if (width === 390) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
   const menu = page.getByRole('navigation', { name: 'Navegación de administración' });
   await menu.getByRole('link', { name: 'Configurar pesos de compatibilidad' }).click();
  };
  await abrirReglas();
  const total = page.locator('.admin-weights__total');
  const guardar = page.getByRole('button', { name: 'Guardar cambios', exact: true });
  const vivienda = page.getByLabel('Vivienda', { exact: true });
  const rutina = page.getByLabel('Rutina', { exact: true });
  const convivencia = page.getByLabel('Convivencia', { exact: true });
  await expect(total).toContainText('Total: 100%');
  await expect(page.getByRole('heading', { name: 'Configurar pesos de compatibilidad' })).toBeVisible();

  await vivienda.fill('40');
  await expect(total).toContainText('Total: 110%');
  await expect(guardar).toBeDisabled();
  await expect(page.locator('.admin-weights__track span').first()).toHaveAttribute('style', /width: 40%/);
  await rutina.fill('60');
  await convivencia.clear();
  await expect(guardar).toBeDisabled();
  await expect(convivencia).toHaveAttribute('aria-invalid', 'true');
  await convivencia.fill('0');
  await expect(guardar).toBeEnabled();
  await convivencia.fill('30.5');
  await expect(guardar).toBeDisabled();
  expect(cambios).toHaveLength(0);

  await rutina.fill('30');
  await convivencia.fill('30');
  await expect(total).toContainText('Total: 100%');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await guardar.press('Enter');
  await expect(page.getByText('petly-compat-v2', { exact: true })).toBeVisible();
  await expect(page.getByText('Pesos guardados.', { exact: false })).toBeVisible();
  await nav(page, '/administracion/albergues');
  await abrirReglas();
  await expect(vivienda).toHaveValue('40');
  expect(cambios).toEqual([{ pesos: { vivienda: 40, rutina: 30, convivencia: 30 } }]);
 });
}

test('Simulada: borrador de descripción editable sin guardado automático',async({page})=>{
 const animal={id:1,nombre:'Mascota Sprint 2',especie:'PERRO',sexo:'HEMBRA',tamanio:'GRANDE',temperamento:'POR_EVALUAR',energia:'ALTA',edad_anos:2,edad_meses:0,descripcion:'Descripción original. Juega con otros perros.',estado:'DISPONIBLE',foto_principal:'/test.png'};
 let writes=0,generates=0;
 await login(page,'ALBERGUE',async(route,path)=>{
  let result;
  if(path==='/api/mascotas/')result={results:[animal],count:1,next:null};
  else if(path==='/api/mascotas/1/'){
   if(route.request().method()==='PATCH'){
    writes++;const body=route.request().postData();expect(body).toContain('Descripción revisada.');expect(body).toContain('TRANQUILO');
    animal.descripcion='Descripción revisada.';animal.temperamento='TRANQUILO';
   }result=animal;
  }else if(path.endsWith('/generar-descripcion-borrador/')){
   generates++;
   if(generates===1){await route.fulfill({status:502,json:{detail:'Gemini no disponible. Reintenta.'}});return true;}
   result={borrador:'Pelaje marrón.',guardado:false};
  }else return false;
  await route.fulfill({json:result});return true;
 });
 await nav(page,'/albergue/mascotas');
 await page.getByRole('button',{name:'Ver opciones de Mascota Sprint 2',exact:true}).click();
 await page.getByRole('link',{name:'Editar mascota',exact:true}).click();
 const original=page.getByRole('textbox',{name:'Descripción de la mascota',exact:true});
 const generate=page.getByRole('button',{name:'Sugerir descripción con IA',exact:true});
 await generate.click();await expect(page.getByText('Gemini no disponible. Reintenta.',{exact:true})).toBeVisible();
 await expect(original).toHaveValue(animal.descripcion);
 await generate.click();await expect(page.getByLabel('Borrador editable de Gemini')).toHaveValue('Pelaje marrón.');
 await expect(original).toHaveValue(animal.descripcion);
 await page.getByRole('button',{name:'Descartar borrador',exact:true}).click();
 await expect(original).toHaveValue(animal.descripcion);
 await generate.click();await page.getByLabel('Borrador editable de Gemini').fill('Descripción revisada.');
 await page.getByRole('button',{name:'Aplicar descripción al editor'}).click();
 await expect(page.getByRole('button',{name:/Sugerir temperamento|Proponer mejora de foto/})).toHaveCount(0);
 expect(writes).toBe(0);
 await page.getByLabel('Temperamento',{exact:true}).selectOption('TRANQUILO');
 await page.getByRole('button',{name:'Guardar cambios de mascota'}).click();
 await expect(page.getByText('Mascota guardada.',{exact:true})).toBeVisible();expect(writes).toBe(1);
 await page.getByRole('button',{name:'Ver opciones de Mascota Sprint 2',exact:true}).click();
 await page.getByRole('link',{name:'Editar mascota',exact:true}).click();
 await expect(original).toHaveValue('Descripción revisada.');
 await expect(page.getByLabel('Temperamento',{exact:true})).toHaveValue('TRANQUILO');
});


test('Simulada: catálogo conserva todos los estados y permite solicitar solo disponibles', async ({ page }) => {
  const animals = ['Disponible', 'En Proceso', 'Adoptado'].map((estado, index) => ({
    ...pet, id: index + 1, nombre: `Mascota estado ${index + 1}`, estado,
  }));
  await login(page, 'ADOPTANTE', async (route, path) => {
    if (path !== '/api/catalogo') return false;
    await route.fulfill({ json: { items: animals, total: animals.length, page: 1, pageSize: 12 } });
    return true;
  });
  await nav(page, '/adoptante/catalogo?especie=Perro&vista=todos');
  await expect(page.locator('article.pet-card')).toHaveCount(3);
  for (const animal of animals) {
    const card = page.locator('article.pet-card').filter({
      has: page.getByRole('heading', { name: animal.nombre, exact: true }),
    });
    await expect(card.getByText(animal.estado, { exact: true })).toBeVisible();
    await expect(card.getByText('100% compatible', { exact: true })).toBeVisible();
    await expect(card.getByRole('link', { name: `Ver detalle de ${animal.nombre}`, exact: true })).toBeVisible();
    await expect(card.getByRole('link', { name: `Solicitar adopción de ${animal.nombre}`, exact: true }))
      .toHaveCount(animal.estado === 'Disponible' ? 1 : 0);
  }
});
