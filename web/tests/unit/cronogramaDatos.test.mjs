import assert from 'node:assert/strict';
import { test } from 'node:test';
import { etiquetaSeguimiento } from '../../src/features/seguimiento/cronogramaDatos.ts';

test('la entrega tardía tiene una etiqueta según quién la consulta', () => {
  const row = { estado_entrega: 'FUERA_DE_PLAZO', estado: 'REALIZADO' };
  assert.equal(etiquetaSeguimiento(row, true), 'Enviado fuera de plazo');
  assert.equal(etiquetaSeguimiento(row), 'Recibido fuera de plazo');
});

test('el estado de entrega tiene prioridad y los estados desconocidos se conservan', () => {
  assert.equal(etiquetaSeguimiento({ estado_entrega: 'ENVIADA', estado: 'PROGRAMADO' }), 'Reporte enviado');
  assert.equal(etiquetaSeguimiento({ estado_entrega: null, estado: 'PROGRAMADO' }), 'Programada');
  assert.equal(etiquetaSeguimiento({ estado_entrega: null, estado: 'OTRO' }), 'OTRO');
});
