// Pruebas del puente sin hardware ni red:  cd tool/puente && npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { parseLine, relativeSound } from '../lib/protocol.mjs';
import { WindowAggregator } from '../lib/aggregate.mjs';
import { PendingQueue } from '../lib/queue.mjs';
import { redact } from '../lib/log.mjs';
import { encode, decode, FirebaseClient } from '../lib/firebase.mjs';

test('línea válida', () => {
  const r = parseLine('MV1;12;23.4;51.0;140;310\r');
  assert.deepEqual(r, {
    ok: true,
    sample: { seq: 12, temperatureC: 23.4, humidityPct: 51, soundAvgPP: 140, soundMaxPP: 310 },
  });
});

test('lecturas inválidas se descartan sin inventar valores', () => {
  assert.equal(parseLine('').ok, false);
  assert.equal(parseLine('hola').ok, false);
  assert.equal(parseLine('MV1;1;23').ok, false);
  assert.equal(parseLine('MV1;x;23;50;1;2').ok, false);
  // DHT22 sin respuesta (nan): temperatura y humedad null; el sonido sigue.
  const dht = parseLine('MV1;3;nan;nan;100;200');
  assert.equal(dht.ok, true);
  assert.equal(dht.sample.temperatureC, null);
  assert.equal(dht.sample.humidityPct, null);
  // Fuera de rango físico del DHT22 → null, nunca 0.
  assert.equal(parseLine('MV1;4;120;50;100;200').sample.temperatureC, null);
  assert.equal(parseLine('MV1;5;20;140;100;200').sample.humidityPct, null);
  // Sonido imposible (promedio > máximo o fuera del ADC) → null.
  assert.equal(parseLine('MV1;6;20;50;900;100').sample.soundAvgPP, null);
  assert.equal(parseLine('MV1;7;20;50;100;5000').sample.soundMaxPP, null);
  // Nada válido: la línea entera es inválida.
  assert.equal(parseLine('MV1;8;nan;nan;-1;-1').ok, false);
});

test('sonido relativo 0–100 con escala configurable (no dB)', () => {
  assert.equal(relativeSound(300, 600), 50);
  assert.equal(relativeSound(900, 600), 100);
  assert.equal(relativeSound(null, 600), null);
});

test('resumen de una ventana: medianas, promedio, máximo y estado', () => {
  let now = 0;
  const agg = new WindowAggregator({ soundFullScale: 600, now: () => now });
  agg.add(parseLine('MV1;1;22.0;40;120;300'));
  agg.add(parseLine('MV1;2;24.0;44;180;420'));
  agg.add(parseLine('MV1;2;24.0;44;180;420')); // secuencia repetida
  agg.add(parseLine('MV1;3;23.0;42;150;360'));
  agg.add(parseLine('basura'));
  now = 60000;
  const s = agg.flush({ connected: true });
  assert.equal(s.status, 'ok');
  assert.equal(s.temperatureC, 23);
  assert.equal(s.humidityPct, 42);
  assert.equal(s.soundLevel, 25); // promedio 150/600
  assert.equal(s.soundPeak, 70); // máximo 420/600
  assert.equal(s.samples, 3);
  assert.equal(s.invalidSamples, 1);
  assert.equal(s.windowStart, 0);
  assert.equal(s.measuredAt, 60000);
});

test('estados: parcial, sin muestras y desconectado (nunca ceros)', () => {
  let now = 0;
  const agg = new WindowAggregator({ now: () => now });
  agg.add(parseLine('MV1;1;nan;nan;100;200'));
  now = 1;
  const partial = agg.flush({ connected: true });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.temperatureC, null);

  agg.markConnected();
  const empty = agg.flush({ connected: true });
  assert.equal(empty.status, 'noSamples');
  assert.equal(empty.soundLevel, null);

  const off = agg.flush({ connected: false });
  assert.equal(off.status, 'disconnected');
  assert.equal(off.temperatureC, null);
  assert.equal(off.humidityPct, null);
});

test('cola sin internet: persiste, no duplica, limita tamaño y antigüedad', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puente-'));
  const file = path.join(dir, 'pendientes.json');
  let now = 10 * 3600e3;
  const q = new PendingQueue(file, { max: 3, maxAgeMs: 3600e3, now: () => now });
  const s = (t) => ({ measuredAt: t, windowStart: t - 60000 });
  assert.equal(q.push('a', s(now)), true);
  assert.equal(q.push('a', s(now)), false);
  q.push('b', s(now));
  q.push('c', s(now));
  q.push('d', s(now));
  assert.equal(q.size, 3);
  assert.deepEqual(q.peek(3).map((i) => i.id), ['b', 'c', 'd']);
  // Tras reiniciar el programa se recupera.
  const again = new PendingQueue(file, { max: 3, maxAgeMs: 3600e3, now: () => now });
  assert.equal(again.size, 3);
  // Lo más antiguo que el máximo se descarta.
  now += 2 * 3600e3;
  again.prune();
  assert.equal(again.size, 0);
  // Reintentos limitados.
  again.push('x', s(now));
  for (let i = 0; i < 3; i++) again.failed('x', 3);
  assert.equal(again.size, 0);
});

test('el registro no escribe correos ni tokens', () => {
  const line = redact('fallo para sensor.aula@ejemplo.test con eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc AIzaSyA123456789012345678901234');
  assert.doesNotMatch(line, /@ejemplo/);
  assert.doesNotMatch(line, /eyJhbGci/);
  assert.doesNotMatch(line, /AIzaSy/);
});

test('codificación de valores de Firestore y id de historial estable', () => {
  assert.deepEqual(encode(null), { nullValue: null });
  assert.deepEqual(encode(3), { integerValue: '3' });
  assert.deepEqual(encode(2.5), { doubleValue: 2.5 });
  assert.equal(decode(encode('hola')), 'hola');
  const d = new Date('2026-11-30T10:00:00Z');
  assert.equal(decode(encode(d)).toISOString(), d.toISOString());
  assert.equal(
    FirebaseClient.historyId('disp_abc', { windowStart: Date.parse('2026-11-30T10:00:00Z') }),
    'disp_abc_1796032800',
  );
});

test('iluminación: comando, confirmación y sincronización', async () => {
  const { lightCommand, parseLightAck } = await import('../lib/protocol.mjs');
  const { LightSync } = await import('../lib/lighting.mjs');
  assert.equal(lightCommand([60, 30, 0]), 'LUZ;60;30;0\n');
  assert.equal(lightCommand([101, 0, 0]), null);
  assert.equal(lightCommand([1, 2]), null);
  assert.deepEqual(parseLightAck('LUZOK;60;30;0\r'), [60, 30, 0]);
  assert.equal(parseLightAck('LUZOK;60;30'), null);
  assert.equal(parseLightAck('LUZOK;60;-1;0'), null);
  assert.equal(parseLightAck('MV1;1;20;40;10;20'), null);

  let now = 0;
  const s = new LightSync({ resendMs: 3000, now: () => now });
  assert.equal(s.commandToSend(), null, 'sin petición no envía nada');
  s.onDevice({ lighting: { levels: [60, 30, 0] } });
  assert.equal(s.commandToSend(), 'LUZ;60;30;0\n');
  assert.equal(s.commandToSend(), null, 'no repite antes de 3 s');
  now = 3000;
  assert.equal(s.commandToSend(), 'LUZ;60;30;0\n', 'reintenta si no hubo LUZOK');
  s.onAck([60, 30, 0]);
  now = 9000;
  assert.equal(s.commandToSend(), null, 'confirmado: no reenvía');
  assert.deepEqual(s.toReport(), [60, 30, 0]);
  s.markReported([60, 30, 0]);
  assert.equal(s.toReport(), null);
  // El Uno se reinicia al reconectar: vuelve a enviar.
  s.onDisconnect();
  s.onAck([0, 0, 0]);
  assert.equal(s.commandToSend(), 'LUZ;60;30;0\n');
  assert.deepEqual(s.toReport(), [0, 0, 0], 'informa que quedó apagado');
});

test('firmware JSON del equipo: lecturas, sectores y comandos', async () => {
  const { parseJsonLine, jsonLightCommand } = await import('../lib/protocol.mjs');
  const real = '{"temperatura":28.00,"humedad":62.80,"sonido":33,"sonidoBruto":14,'
    + '"sector1":255,"sector2":255,"sector3":0,"sector4":0,"sector5":128,"sector6":128}';
  const r = parseJsonLine(real, 7);
  assert.equal(r.result.ok, true);
  assert.deepEqual(r.result.sample, {
    seq: 7, temperatureC: 28, humidityPct: 62.8, soundAvgPP: 33, soundMaxPP: 33,
  });
  assert.equal(r.sectors, 6);
  assert.deepEqual(r.lights, [100, 0, 50]);
  // Sectores de una zona distintos: la zona no está confirmada.
  assert.equal(parseJsonLine(real.replace('"sector2":255', '"sector2":10'), 0).lights, null);
  // DHT sin lectura (null) y valores imposibles: sin inventar datos.
  const sinDht = parseJsonLine('{"temperatura":null,"humedad":null,"sonido":20}', 0);
  assert.equal(sinDht.result.sample.temperatureC, null);
  assert.equal(parseJsonLine('{"temperatura":150,"humedad":-2,"sonido":5000}', 0).result.ok, false);
  assert.equal(parseJsonLine('{roto', 0).result.ok, false);
  assert.equal(parseJsonLine('MV1;1;2;3;4;5', 0), null);
  // 3 sectores (versión anterior del firmware): zona = sector.
  assert.deepEqual(
    parseJsonLine('{"temperatura":20,"humedad":40,"sonido":3,"sector1":0,"sector2":255,"sector3":26}', 0).lights,
    [0, 100, 10],
  );
  assert.equal(jsonLightCommand([100, 0, 50]), '1,255\n2,255\n3,0\n4,0\n5,128\n6,128\n');
  assert.equal(jsonLightCommand([100, 0, 50], 3), '1,255\n2,0\n3,128\n');
  assert.equal(jsonLightCommand([101, 0, 0]), null);
  // Ida y vuelta 0–100 % ↔ 0–255 sin pérdidas.
  for (let p = 0; p <= 100; p++) {
    const v = Math.round((p * 255) / 100);
    assert.equal(Math.round((v * 100) / 255), p);
  }
});
