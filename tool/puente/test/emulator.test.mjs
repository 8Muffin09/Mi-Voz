// El puente real (cliente REST) contra los emuladores de Firebase:
//   firebase emulators:exec --project demo-mivoz --only auth,firestore \
//     "node --test tool/puente/test/emulator.test.mjs"
// (necesita firebase/tests/node_modules: cd firebase/tests && npm install)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collection, getDocs, getDoc as getDocSdk, doc as docSdk, deleteDoc,
} from '../../../firebase/tests/sdk.mjs';

import {
  newDevice, uniqueEmail, registerVerified, createClass, doc, getDoc, writeBatch,
  serverTimestamp, rejects,
} from '../../../firebase/tests/helpers.mjs';
import { FirebaseClient, NetworkError, PermissionError } from '../lib/firebase.mjs';
import { PendingQueue } from '../lib/queue.mjs';

const cfg = {
  projectId: process.env.MIVOZ_TEST_PROJECT ?? 'demo-mivoz',
  apiKey: 'demo-key',
  databaseId: 'mivoz',
  authEmulator: '127.0.0.1:9099',
  firestoreEmulator: '127.0.0.1:8080',
};

const devices = [];
test.after(async () => {
  await Promise.all(devices.map((d) => d.close()));
});

function summary(offsetMs = 0, extra = {}) {
  const end = Date.now() - offsetMs;
  return {
    status: 'ok', temperatureC: 23.5, humidityPct: 47, soundLevel: 31.5, soundPeak: 58,
    samples: 30, invalidSamples: 1, windowStart: end - 60000, measuredAt: end, ...extra,
  };
}

async function setup() {
  const teacher = newDevice('docente');
  devices.push(teacher);
  const user = await registerVerified(teacher, { email: uniqueEmail('docente'), name: 'Ana', role: 'docente' });
  const classId = await createClass(teacher, user, '1.º A', 'Ana');

  const bridge = new FirebaseClient(cfg);
  await bridge.signUp(uniqueEmail('sensor'), 'clave1234');
  await bridge.announce('PC del aula');

  // La docente ve el sensor disponible en la lista y lo elige (sin códigos).
  const pairing = await getDoc(doc(teacher.db, `sensor_pairings/${bridge.uid}`));
  assert.equal(pairing.get('label'), 'PC del aula');
  const deviceId = `disp_${bridge.uid}`;
  const batch = writeBatch(teacher.db);
  batch.set(doc(teacher.db, `sensor_devices/${deviceId}`), {
    deviceId, classId, name: 'Sensor 1.º A', bridgeUid: pairing.get('bridgeUid'),
    pairingId: bridge.uid, assignedBy: user.uid, assignedAt: serverTimestamp(), enabled: true,
    thresholds: { tempLowC: 18, tempHighC: 27, humidityLowPct: 30, humidityHighPct: 70, soundModerate: 40, soundHigh: 70 },
  });
  batch.delete(doc(teacher.db, `sensor_pairings/${bridge.uid}`));
  await batch.commit();
  return { teacher, user, classId, bridge, deviceId };
}

test('P1. Emparejar, publicar y que la docente vea la lectura', async () => {
  const { teacher, classId, bridge, deviceId } = await setup();
  const device = await bridge.findAssignment();
  assert.equal(device.deviceId, deviceId);
  assert.equal(device.classId, classId);
  const r = await bridge.publish(device, summary());
  assert.equal(r.duplicate, false);
  const latest = await getDocSdk(docSdk(teacher.db, `classes/${classId}/environment/latest`));
  assert.equal(latest.get('temperatureC'), 23.5);
  assert.equal(latest.get('source'), 'arduino');
  assert.ok(latest.get('receivedAt'));
});

test('P2. Reenviar la misma ventana no duplica', async () => {
  const { teacher, classId, bridge } = await setup();
  const device = await bridge.findAssignment();
  const s = summary();
  await bridge.publish(device, s);
  const again = await bridge.publish(device, s);
  assert.equal(again.duplicate, true);
  const all = await getDocs(collection(teacher.db, `classes/${classId}/environment_history`));
  assert.equal(all.size, 1);
});

test('P3. Lectura inválida: el servidor la rechaza', async () => {
  const { bridge } = await setup();
  const device = await bridge.findAssignment();
  await assert.rejects(bridge.publish(device, summary(0, { temperatureC: 150 })), PermissionError);
});

test('P4. Sin internet: error de red, queda en cola y se envía al volver', async () => {
  const { teacher, classId, bridge } = await setup();
  const device = await bridge.findAssignment();
  const offline = new FirebaseClient(cfg, {
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
  });
  Object.assign(offline, { idToken: bridge.idToken, tokenExpires: bridge.tokenExpires, uid: bridge.uid });
  const s = summary();
  await assert.rejects(offline.publish(device, s), NetworkError);
  const q = new PendingQueue(null);
  q.push(FirebaseClient.historyId(device.deviceId, s), s);
  for (const item of q.peek(10)) {
    await bridge.publish(device, item.summary, { updateLatest: false });
    q.remove(item.id);
  }
  assert.equal(q.size, 0);
  const all = await getDocs(collection(teacher.db, `classes/${classId}/environment_history`));
  assert.equal(all.size, 1);
});

test('P5. Retención: el puente borra su historial antiguo', async () => {
  const { teacher, classId, bridge } = await setup();
  const device = await bridge.findAssignment();
  await bridge.publish(device, summary(3 * 3600e3), { updateLatest: false });
  await bridge.publish(device, summary());
  const removed = await bridge.purgeOlderThan(device, Date.now() - 3600e3);
  assert.equal(removed, 1);
  const all = await getDocs(collection(teacher.db, `classes/${classId}/environment_history`));
  assert.equal(all.size, 1);
});

test('P6. Desvincular: el puente deja de poder publicar', async () => {
  const { teacher, bridge, deviceId } = await setup();
  const device = await bridge.findAssignment();
  await deleteDoc(doc(teacher.db, `sensor_devices/${deviceId}`));
  await assert.rejects(bridge.publish(device, summary()), PermissionError);
  assert.equal(await bridge.findAssignment(), null);
});

test('P7. Otra cuenta (otro puente) no puede publicar en esa clase', async () => {
  const { classId, bridge } = await setup();
  const device = await bridge.findAssignment();
  const intruder = new FirebaseClient(cfg);
  await intruder.signUp(uniqueEmail('intruso'), 'clave1234');
  await assert.rejects(intruder.publish(device, summary()), PermissionError);
  void classId;
  void rejects;
});

test('P8. Iluminación: el puente lee lo pedido e informa lo aplicado', async () => {
  const { teacher, user, bridge, deviceId } = await setup();
  const { updateDoc } = await import('../../../firebase/tests/sdk.mjs');
  await updateDoc(doc(teacher.db, `sensor_devices/${deviceId}`), {
    lighting: { levels: [80, 40, 0], updatedBy: user.uid, updatedAt: serverTimestamp() },
  });
  const device = await bridge.findAssignment();
  assert.deepEqual(device.lighting.levels, [80, 40, 0]);
  await bridge.reportLightApplied(device, [80, 40, 0]);
  const seen = await getDocSdk(docSdk(teacher.db, `sensor_devices/${deviceId}`));
  assert.deepEqual(seen.get('lightingApplied.levels'), [80, 40, 0]);
  assert.ok(seen.get('lightingApplied.at'), 'hora del servidor');
  await assert.rejects(bridge.reportLightApplied(device, [150, 0, 0]), PermissionError);
});
