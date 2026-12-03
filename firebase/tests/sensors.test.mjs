// Sensores del aula contra los emuladores: el "puente" es otra instancia del
// SDK con su propia cuenta (como el programa puente en la PC).
//   firebase emulators:exec --project demo-mivoz --only auth,firestore \
//     "node --test --test-concurrency=1 firebase/tests/sensors.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collection, getDocs, deleteDoc, updateDoc, runTransaction, Timestamp,
} from 'firebase/firestore';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import {
  newDevice, uniqueEmail, registerVerified, doc, getDoc, setDoc, writeBatch,
  serverTimestamp, createClass, createChild, requestData, rejects,
} from './helpers.mjs';
import { createInvitation, redeem, review, pendingFor } from './invitations.mjs';

const devices = [];
function device(label) {
  const d = newDevice(label);
  devices.push(d);
  return d;
}
test.after(async () => {
  await Promise.all(devices.map((d) => d.close()));
});

/** Cuenta del puente (sin correo verificado, como la del programa puente). */
async function bridge() {
  const b = device('puente');
  const cred = await createUserWithEmailAndPassword(b.auth, uniqueEmail('puente'), 'clave1234');
  return { phone: b, uid: cred.user.uid };
}

/** El puente se anuncia como disponible (sin códigos): su uid es el id. */
async function announce(b, label = 'PC del aula') {
  await setDoc(doc(b.phone.db, `sensor_pairings/${b.uid}`), {
    bridgeUid: b.uid, label, createdAt: serverTimestamp(),
  });
  return b.uid;
}

async function teacherWithSensor() {
  const phone = device('docente');
  const user = await registerVerified(phone, { email: uniqueEmail('docente'), name: 'Ana', role: 'docente' });
  const classId = await createClass(phone, user, '1.º A', 'Ana');
  const b = await bridge();
  await announce(b);
  const deviceId = `disp_${b.uid}`;
  await claim(phone, user, classId, b, deviceId);
  return { phone, user, classId, b, deviceId };
}

function claim(phone, user, classId, b, deviceId = `disp_${b.uid}`) {
  const batch = writeBatch(phone.db);
  batch.set(doc(phone.db, `sensor_devices/${deviceId}`), {
    deviceId, classId, name: 'Sensor 1.º A', bridgeUid: b.uid, pairingId: b.uid,
    assignedBy: user.uid, assignedAt: serverTimestamp(), enabled: true,
    thresholds: { tempLowC: 18, tempHighC: 27, humidityLowPct: 30, humidityHighPct: 70, soundModerate: 40, soundHigh: 70 },
  });
  batch.delete(doc(phone.db, `sensor_pairings/${b.uid}`));
  return batch.commit();
}

function reading(classId, deviceId, extra = {}) {
  const now = Date.now();
  return {
    deviceId, classId, status: 'ok', source: 'arduino', temperatureC: 24.5,
    humidityPct: 48, soundLevel: 35, soundPeak: 61, samples: 30, invalidSamples: 0,
    windowStart: Timestamp.fromMillis(now - 60000), measuredAt: Timestamp.fromMillis(now),
    receivedAt: serverTimestamp(), ...extra,
  };
}

async function publish(b, classId, deviceId, extra = {}) {
  const data = reading(classId, deviceId, extra);
  const id = `${deviceId}_${Math.floor(data.windowStart.toMillis() / 1000)}`;
  const batch = writeBatch(b.phone.db);
  batch.set(doc(b.phone.db, `classes/${classId}/environment/latest`), data);
  batch.set(doc(b.phone.db, `classes/${classId}/environment_history/${id}`), data);
  await batch.commit();
  return id;
}

test('S1. Sensores disponibles: el puente se anuncia y quien administra la clase lo elige', async () => {
  const phone = device('docente');
  const user = await registerVerified(phone, { email: uniqueEmail('docente'), name: 'Ana', role: 'docente' });
  const classId = await createClass(phone, user, '1.º A', 'Ana');
  const b = await bridge();
  await announce(b, 'Computadora del aula 1');

  // Un puente no puede anunciarse con el uid de otro ni con datos extra.
  const intruso = await bridge();
  await rejects(setDoc(doc(intruso.phone.db, `sensor_pairings/${b.uid}`), {
    bridgeUid: b.uid, label: 'Falso', createdAt: serverTimestamp(),
  }));
  await rejects(setDoc(doc(intruso.phone.db, `sensor_pairings/${intruso.uid}`), {
    bridgeUid: intruso.uid, label: 'X', createdAt: serverTimestamp(), clase: classId,
  }));

  // La docente (correo verificado) ve la lista de sensores disponibles.
  const list = await getDocs(collection(phone.db, 'sensor_pairings'));
  assert.ok(list.docs.some((d) => d.id === b.uid && d.get('label') === 'Computadora del aula 1'));
  // Una cuenta sin verificar (otro puente) no puede listar.
  await rejects(getDocs(collection(intruso.phone.db, 'sensor_pairings')));

  // Otra docente no puede asignarlo a una clase que no es suya.
  const other = device('otra');
  const otherUser = await registerVerified(other, { email: uniqueEmail('otra'), name: 'Eva', role: 'docente' });
  await rejects(claim(other, otherUser, classId, b));
  // Ni borrar el anuncio de un puente sin asignarlo.
  await rejects(deleteDoc(doc(other.db, `sensor_pairings/${b.uid}`)));
  // No se puede elegir un puente que no se anunció (uid inventado).
  await rejects(claim(phone, user, classId, { uid: otherUser.uid }));
  // El id del sensor debe corresponder al puente elegido.
  await rejects(claim(phone, user, classId, b, 'disp_otro'));

  await claim(phone, user, classId, b);
  // El anuncio se consumió: ya no aparece como disponible.
  const gone = await getDoc(doc(phone.db, `sensor_pairings/${b.uid}`));
  assert.equal(gone.exists(), false);
  // El puente ve su asignación (para saber en qué clase publicar).
  const mine = await getDoc(doc(b.phone.db, `sensor_devices/disp_${b.uid}`));
  assert.equal(mine.get('classId'), classId);
});

test('S2. Lecturas válidas: el puente publica y la docente las ve', async () => {
  const t = await teacherWithSensor();
  await publish(t.b, t.classId, t.deviceId);
  const latest = await getDoc(doc(t.phone.db, `classes/${t.classId}/environment/latest`));
  assert.equal(latest.get('temperatureC'), 24.5);
  assert.ok(latest.get('receivedAt'), 'tiene hora del servidor');
  // Faltantes como null (no ceros): se aceptan.
  // (Ventana anterior: otro id de historial, para no chocar con la primera.)
  await publish(t.b, t.classId, t.deviceId, {
    temperatureC: null, humidityPct: null, status: 'partial',
    windowStart: Timestamp.fromMillis(Date.now() - 120000),
    measuredAt: Timestamp.fromMillis(Date.now() - 60000),
  });
});

test('S3. Lecturas inválidas se rechazan en el servidor', async () => {
  const t = await teacherWithSensor();
  await rejects(publish(t.b, t.classId, t.deviceId, { temperatureC: 150 }));
  await rejects(publish(t.b, t.classId, t.deviceId, { humidityPct: -3 }));
  await rejects(publish(t.b, t.classId, t.deviceId, { soundLevel: 300 }));
  await rejects(publish(t.b, t.classId, t.deviceId, { status: 'excelente' }));
  // Campos no previstos (p. ej. audio) se rechazan.
  await rejects(publish(t.b, t.classId, t.deviceId, { audio: 'base64...' }));
  // Hora de medición futura (reloj de la PC muy adelantado).
  await rejects(publish(t.b, t.classId, t.deviceId, {
    measuredAt: Timestamp.fromMillis(Date.now() + 3600e3),
    windowStart: Timestamp.fromMillis(Date.now() + 3500e3),
  }));
});

test('S4. Un puente no publica en otra clase ni con otro sensor; desvincular corta la publicación', async () => {
  const t = await teacherWithSensor();
  const other = await teacherWithSensor();
  await rejects(publish(t.b, other.classId, t.deviceId));
  await rejects(publish(t.b, other.classId, other.deviceId));
  await rejects(publish(other.b, t.classId, t.deviceId));
  // La docente desvincula el sensor: el puente ya no puede publicar.
  await deleteDoc(doc(t.phone.db, `sensor_devices/${t.deviceId}`));
  await rejects(publish(t.b, t.classId, t.deviceId));
});

test('S5. Reenviar la misma ventana no duplica el historial', async () => {
  const t = await teacherWithSensor();
  const data = reading(t.classId, t.deviceId);
  const id = `${t.deviceId}_${Math.floor(data.windowStart.toMillis() / 1000)}`;
  const ref = doc(t.b.phone.db, `classes/${t.classId}/environment_history/${id}`);
  await setDoc(ref, data);
  // Un segundo envío de la misma ventana es una "actualización": rechazada.
  await rejects(setDoc(ref, { ...data, temperatureC: 30 }));
  const all = await getDocs(collection(t.phone.db, `classes/${t.classId}/environment_history`));
  assert.equal(all.size, 1);
  assert.equal(all.docs[0].get('temperatureC'), 24.5);
  // Retención: el puente borra sus entradas antiguas.
  await deleteDoc(ref);
});

test('S6. Nadie ajeno consulta el ambiente de otra clase', async () => {
  const t = await teacherWithSensor();
  await publish(t.b, t.classId, t.deviceId);
  const stranger = device('ajena');
  await registerVerified(stranger, { email: uniqueEmail('ajena'), name: 'Otra', role: 'docente' });
  await rejects(getDoc(doc(stranger.db, `classes/${t.classId}/environment/latest`)));
  await rejects(getDocs(collection(stranger.db, `classes/${t.classId}/environment_history`)));
  await rejects(getDoc(doc(stranger.db, `sensor_devices/${t.deviceId}`)));
  // Sin sesión tampoco.
  const anon = device('sin-sesion');
  await rejects(getDoc(doc(anon.db, `classes/${t.classId}/environment/latest`)));
  // Ni puede cambiar umbrales.
  await rejects(updateDoc(doc(stranger.db, `sensor_devices/${t.deviceId}`), {
    thresholds: { tempLowC: 0, tempHighC: 1, humidityLowPct: 0, humidityHighPct: 1, soundModerate: 0, soundHigh: 1 },
  }));
});

test('S7. Contexto en la solicitud: copia exacta de un resumen cercano, una sola vez', async () => {
  const t = await teacherWithSensor();
  const fam = device('familia');
  const famUser = await registerVerified(fam, { email: uniqueEmail('familia'), name: 'Rosa', role: 'madre' });
  const childId = await createChild(fam, famUser, 'Leo', 'Rosa');
  const code = await createInvitation(t.phone, { type: 'classroom', targetId: t.classId });
  await redeem(fam, code, childId);
  const [req] = await pendingFor(t.phone);
  await review(t.phone, req, true);

  const entryId = await publish(t.b, t.classId, t.deviceId);
  // El niño comunica "Me molesta el ruido".
  const rid = `req-${Date.now()}`;
  const ref = doc(fam.db, `children/${childId}/communication_requests/${rid}`);
  await runTransaction(fam.db, async (tx) => {
    tx.set(ref, requestData(childId, famUser.uid, rid, 'Me molesta mucho el ruido'));
  });
  const entry = (await getDoc(doc(t.phone.db, `classes/${t.classId}/environment_history/${entryId}`))).data();
  const copy = {
    classId: t.classId, entryId, deviceId: entry.deviceId, temperatureC: entry.temperatureC,
    humidityPct: entry.humidityPct, soundLevel: entry.soundLevel, soundPeak: entry.soundPeak,
    measuredAt: entry.measuredAt, source: entry.source, status: entry.status,
    attachedBy: t.user.uid, attachedAt: serverTimestamp(),
  };
  const tRef = doc(t.phone.db, `children/${childId}/communication_requests/${rid}`);
  // Datos alterados: rechazado.
  await rejects(updateDoc(tRef, { environment: { ...copy, soundLevel: 99 } }));
  // La familia no puede escribir el contexto (no es docente de la clase).
  await rejects(updateDoc(ref, { environment: { ...copy, attachedBy: famUser.uid } }));
  await updateDoc(tRef, { environment: copy });
  // Una sola vez.
  await rejects(updateDoc(tRef, { environment: copy }));
  const seen = await getDoc(ref);
  assert.equal(seen.get('environment.soundLevel'), 35);
});

test('S8. Iluminación: docentes de la clase la piden y solo el puente informa lo aplicado', async () => {
  const t = await teacherWithSensor();
  const ref = doc(t.phone.db, `sensor_devices/${t.deviceId}`);
  const pedir = (who, levels, by = t.user.uid) => updateDoc(doc(who.db, `sensor_devices/${t.deviceId}`), {
    lighting: { levels, updatedBy: by, updatedAt: serverTimestamp() },
  });
  await pedir(t.phone, [60, 30, 0]);
  assert.deepEqual((await getDoc(ref)).get('lighting.levels'), [60, 30, 0]);
  // Valores fuera de rango, decimales o zonas de más: rechazados.
  await rejects(pedir(t.phone, [120, 0, 0]));
  await rejects(pedir(t.phone, [50.5, 0, 0]));
  await rejects(pedir(t.phone, [10, 10, 10, 10]));
  // Firmar como otra persona: rechazado.
  await rejects(pedir(t.phone, [10, 10, 10], 'otro-uid'));
  // Una docente de otra clase y el puente no pueden pedir iluminación.
  const other = await teacherWithSensor();
  await rejects(pedir(other.phone, [10, 10, 10], other.user.uid));
  await rejects(pedir(t.b.phone, [10, 10, 10], t.b.uid));

  // El puente informa lo que confirmó el Arduino.
  const informar = (who, levels) => updateDoc(doc(who.db, `sensor_devices/${t.deviceId}`), {
    lightingApplied: { levels, at: serverTimestamp() },
  });
  await informar(t.b.phone, [60, 30, 0]);
  assert.deepEqual((await getDoc(ref)).get('lightingApplied.levels'), [60, 30, 0]);
  // La docente no puede fingir que ya se aplicó; otro puente tampoco.
  await rejects(informar(t.phone, [0, 0, 0]));
  await rejects(informar(other.b.phone, [0, 0, 0]));
  // El puente no puede cambiar otros campos (p. ej. la clase).
  await rejects(updateDoc(doc(t.b.phone.db, `sensor_devices/${t.deviceId}`), { classId: other.classId }));
});
