import { expect, test } from '@playwright/test';

test('el adoptante abre el contrato desde el seguimiento y recibe su código en avisos privados', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T10:01:00Z'));
  const version = 'a'.repeat(64);
  const contract = {
    public_id: 'contrato-prueba-42',
    solicitud_id: 42,
    estado: 'EN_FIRMA',
    estado_display: 'En firma',
    url_firma: '',
    documento_disponible: false,
    generado_en: '2026-11-30T10:00:00Z',
    firmado_en: null,
    error_integracion: '',
    modo_firma: 'CODIGO',
    version_hash: version,
    contenido_html: '<h1>Contrato de adopción responsable</h1><p>Condiciones acordadas.</p>',
    snapshot: { terminosVersion: 'test-1', terminos: 'Condiciones acordadas.' },
    firmas: [
      { rol: 'ADOPTANTE', parte: 'Adoptante', firmado: false, firmante: '', consentido_en: null },
      { rol: 'ALBERGUE', parte: 'Responsable del albergue', firmado: true, firmante: 'Responsable', consentido_en: '2026-11-30T10:00:00Z' },
    ],
  };
  let codigoSolicitado = false;
  const codigo = '482617';

  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const send = (json, status = 200) => route.fulfill({ json, status });

    if (url.pathname === '/api/auth/refresh') return send({ detail: 'Sin sesión' }, 401);
    if (url.pathname === '/api/auth/login') return send({
      token: 'token-adoptante-prueba', expiresIn: 3600,
      user: { id: '17', correo: 'adoptante@example.test', rol: 'ADOPTANTE' },
    });
    if (url.pathname === '/api/auth/me') return send({
      id: '17', correo: 'adoptante@example.test', rol: 'ADOPTANTE',
    });
    if (url.pathname === '/api/solicitudes/42/seguimiento') return send({
      solicitudId: 42, estadoActual: 'APROBADA', albergueId: 5, cerradoEn: null,
      eventos: [{
        id: 8, tipo: 'CONTRATO_GENERADO', tipo_display: 'Contrato generado',
        estado_anterior: 'APROBADA', estado_nuevo: 'APROBADA',
        descripcion: 'Se generó el borrador de adopción.', ocurrido_en: '2026-11-30T10:00:00Z',
      }],
    });
    if (url.pathname === '/api/contratos/' && url.searchParams.get('solicitud_id') === '42') {
      return send({ results: [contract] });
    }
    if (url.pathname === `/api/contratos/${contract.public_id}/firma/codigo/` && request.method() === 'POST') {
      codigoSolicitado = true;
      return send({ ...contract, expira_en: '2026-11-30T10:05:00Z' });
    }
    if (url.pathname === '/api/acceso/notificaciones/') return send({
      no_leidas: codigoSolicitado ? 1 : 0,
      results: codigoSolicitado ? [{
        id: 22, solicitud_id: 99, tipo: 'CODIGO_FIRMA', titulo: 'Código privado para firmar contrato',
        mensaje: 'Código de otra solicitud.',
        ocurrido_en: '2026-11-30T10:00:01Z', leido_en: null,
        codigo_firma: '123456', codigo_firma_vence_en: '2026-11-30T10:05:00Z', codigo_firma_version: version,
      }, {
        id: 21, solicitud_id: 42, tipo: 'CODIGO_FIRMA', titulo: 'Código privado para firmar contrato',
        mensaje: 'Usa este código dentro de Petly para confirmar que revisaste el contrato y su versión.',
        ocurrido_en: '2026-11-30T10:00:00Z', leido_en: null,
        codigo_firma: codigo, codigo_firma_vence_en: '2026-11-30T10:05:00Z', codigo_firma_version: version,
      }] : [],
    });
    if (url.pathname === '/api/acceso/solicitudes/42/fotos-hogar/') return send([]);
    return send({ results: [], no_leidas: 0 }, 404);
  });

  await page.goto('/acceso');
  await page.getByLabel('Correo electrónico', { exact: true }).fill('adoptante@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL('/adoptante/elegir-albergue');
  await page.evaluate(() => {
    window.history.pushState({}, '', '/adoptante/solicitudes/42');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  const firmar = page.getByRole('button', { name: 'Firmar contrato', exact: true });
  await expect(firmar).toBeVisible();
  await expect(page.locator('.tracking-contract-action .contract-signature'))
    .toContainText('Responsable del albergue: firmó esta versión');
  await firmar.click();
  const preview = page.getByRole('dialog', { name: 'Revisar y firmar contrato' });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('adoptante titular');
  await expect(preview.locator('iframe')).toHaveAttribute('srcdoc', /Contrato de adopción responsable/);
  await preview.getByRole('button', { name: 'Solicitar código privado' }).click();
  await expect(preview).toContainText('El código fue enviado a tus notificaciones privadas de Petly.');
  expect(codigoSolicitado).toBe(true);
  const notificacion = preview.getByRole('button', { name: 'Ver notificación' });
  await notificacion.press('Enter');
  const aviso = preview.getByRole('region', { name: 'Notificación privada de firma' });
  await expect(aviso).toContainText(codigo);
  await expect(aviso).not.toContainText('123456');
  await aviso.getByRole('button', { name: 'Usar este código' }).click();
  const campoCodigo = preview.getByLabel('Código de seis dígitos');
  await expect(campoCodigo).toBeFocused();
  await expect(campoCodigo).toHaveValue(codigo);
  await expect(preview.getByRole('button', { name: 'Confirmar mi firma' })).toBeDisabled();
  await preview.getByRole('button', { name: 'Cerrar' }).click();
  await expect(firmar).toBeFocused();

  await page.getByRole('button', { name: /Avisos/ }).click();
  const avisoBandeja = page.locator('#workspace-notifications-menu article')
    .filter({ has: page.getByText(codigo, { exact: true }) });
  await expect(avisoBandeja.getByText(codigo, { exact: true })).toBeVisible();
  await expect(avisoBandeja.getByText(/Versión:/)).toBeVisible();
});
