#!/usr/bin/env node
// Programa puente de Mi Voz: Arduino (USB) → esta computadora → Firebase.
//
//   node puente.mjs puertos                 lista los puertos serie
//   node puente.mjs registrar               crea la cuenta del puente (una vez)
//   node puente.mjs emparejar               muestra un código para la docente
//   node puente.mjs ejecutar                lee el Arduino y publica
//   node puente.mjs ejecutar --simular      datos DE PRUEBA (marcados así)
//
// Configuración: config.json (ver config.example.json). La sesión del
// puente se guarda en credenciales.json (no se sube al repositorio). Ver
// docs/PUENTE_SENSORES.md.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

import { WindowAggregator } from './lib/aggregate.mjs';
import {
  AuthError, FirebaseClient, NetworkError, PermissionError,
} from './lib/firebase.mjs';
import { createLogger } from './lib/log.mjs';
import { LightSync } from './lib/lighting.mjs';
import { parseLightAck, parseLine } from './lib/protocol.mjs';
import { PendingQueue } from './lib/queue.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const command = args[0] ?? 'ayuda';
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const configFile = path.resolve(option('config', path.join(here, 'config.json')));
const dataDir = path.dirname(configFile);
const credentialsFile = path.join(dataDir, 'credenciales.json');

function loadConfig() {
  if (!fs.existsSync(configFile)) {
    console.error(`Falta ${configFile}. Copia config.example.json como config.json.`);
    process.exit(2);
  }
  const cfg = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  return {
    projectId: cfg.projectId,
    apiKey: cfg.apiKey,
    databaseId: cfg.databaseId ?? 'mivoz',
    port: cfg.puerto ?? 'auto',
    baudRate: cfg.baudios ?? 115200,
    publishIntervalS: Math.max(30, cfg.intervaloPublicacionSegundos ?? 60),
    soundFullScale: cfg.sonidoEscalaCompleta ?? 600,
    retentionDays: Math.min(30, Math.max(1, cfg.retencionDias ?? 7)),
    label: cfg.etiqueta ?? 'Computadora del aula',
    // Cada cuánto se consulta la asignación y la iluminación pedida.
    checkIntervalS: Math.max(5, cfg.intervaloLuzSegundos ?? 15),
    authEmulator: cfg.emuladorAuth,
    firestoreEmulator: cfg.emuladorFirestore,
  };
}

function saveCredentials(client) {
  fs.writeFileSync(
    credentialsFile,
    JSON.stringify({ uid: client.uid, refreshToken: client.refreshToken }, null, 2),
    { mode: 0o600 },
  );
}

function sessionClient(cfg, log) {
  const client = new FirebaseClient(cfg, { log });
  if (!fs.existsSync(credentialsFile)) {
    console.error('El puente no tiene cuenta. Ejecuta primero: node puente.mjs registrar');
    process.exit(2);
  }
  const creds = JSON.parse(fs.readFileSync(credentialsFile, 'utf8'));
  client.uid = creds.uid;
  client.useRefreshToken(creds.refreshToken);
  return client;
}

async function ask(question, { hidden = false } = {}) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  if (hidden) {
    // Oculta lo que se escribe (contraseña).
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
  }
  const answer = await rl.question(question);
  rl.close();
  if (hidden) process.stdout.write('\n');
  return answer.trim();
}

// --------------------------------------------------------------- comandos

async function listPorts() {
  const { SerialPort } = await import('serialport');
  const ports = await SerialPort.list();
  if (!ports.length) console.log('No se encontraron puertos serie.');
  for (const p of ports) {
    console.log(`${p.path}\t${p.manufacturer ?? ''}\t${p.vendorId ?? ''}:${p.productId ?? ''}`);
  }
}

async function register(cfg, log) {
  console.log('Cuenta del puente: usa un correo dedicado al sensor (no el de una persona).');
  const email = await ask('Correo de la cuenta del puente: ');
  const password = await ask('Contraseña (mínimo 8 caracteres): ', { hidden: true });
  const client = new FirebaseClient(cfg, { log });
  try {
    await client.signUp(email, password);
    log.info('Cuenta del puente creada.');
  } catch (e) {
    if (!/EMAIL_EXISTS/.test(e.message)) throw e;
    await client.signIn(email, password);
    log.info('La cuenta ya existía: sesión iniciada.');
  }
  // Solo se guarda el token de renovación (no la contraseña).
  saveCredentials(client);
  log.info(`Sesión guardada en ${path.basename(credentialsFile)}.`);
}

async function pair(cfg, log) {
  const client = sessionClient(cfg, log);
  const code = await client.createPairing(cfg.label);
  saveCredentials(client);
  console.log('\n  Código para vincular el sensor: ' + code.slice(0, 4) + '-' + code.slice(4));
  console.log('  En Mi Voz: Clases → (tu clase) → Vincular sensor. Vence en 30 minutos.\n');
  for (let i = 0; i < 60; i++) {
    await sleep(30000);
    const device = await client.findAssignment().catch(() => null);
    if (device) {
      log.info(`Sensor asignado a la clase (${device.name}). Ya puedes ejecutar.`);
      return;
    }
  }
  log.warn('El código venció sin asignarse. Genera otro con "emparejar".');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Lee el Arduino con reconexión automática. */
async function openSerial(cfg, log, onLine, state) {
  const { SerialPort } = await import('serialport');
  const { ReadlineParser } = await import('@serialport/parser-readline');
  for (;;) {
    try {
      let portPath = cfg.port;
      if (portPath === 'auto') {
        const ports = await SerialPort.list();
        const arduino = ports.find((p) =>
          ['2341', '2a03', '1a86', '0403'].includes((p.vendorId ?? '').toLowerCase())
          || /arduino|wch|ch340|ftdi/i.test(p.manufacturer ?? ''));
        if (!arduino) throw new Error('no se encontró un Arduino conectado');
        portPath = arduino.path;
      }
      const port = new SerialPort({ path: portPath, baudRate: cfg.baudRate, autoOpen: false });
      await new Promise((ok, fail) => port.open((e) => (e ? fail(e) : ok())));
      state.connected = true;
      state.port = port;
      log.info(`Arduino conectado en ${portPath}.`);
      const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));
      parser.on('data', onLine);
      await new Promise((done) => {
        port.on('close', done);
        port.on('error', done);
      });
      state.connected = false;
      state.port = null;
      state.onDisconnect?.();
      log.warn('Arduino desconectado. Reintentando cada 5 s…');
    } catch (e) {
      if (state.connected !== false || !state.warned) {
        log.warn(`Sin Arduino: ${e.message}. Reintentando cada 5 s…`);
        state.warned = true;
      }
      state.connected = false;
    }
    await sleep(5000);
  }
}

async function run(cfg, log) {
  const simulate = flag('simular');
  const client = sessionClient(cfg, log);
  const queue = new PendingQueue(path.join(dataDir, 'pendientes.json'));
  const agg = new WindowAggregator({ soundFullScale: cfg.soundFullScale });
  const state = { connected: false, warned: false, port: null };
  const light = new LightSync();
  state.onDisconnect = () => light.onDisconnect();
  let device = null;
  let lastProblem = '';
  let backoffMs = 0;
  let nextPurge = 0;

  // Solo se registra un aviso cuando cambia (la consulta es frecuente).
  const problem = (msg) => {
    if (msg !== lastProblem) log.warn(msg);
    lastProblem = msg;
  };

  async function refreshAssignment() {
    try {
      const d = await client.findAssignment();
      saveCredentials(client);
      if (!d) {
        if (device) log.warn('El sensor fue desvinculado de la clase. Se deja de publicar.');
        device = null;
        problem('Sensor sin asignar: ejecuta "emparejar" y pide a la docente que lo vincule.');
      } else if (!d.enabled) {
        device = null;
        problem('El sensor está desactivado en Mi Voz.');
      } else {
        if (!device || device.classId !== d.classId) log.info(`Publicando para "${d.name}".`);
        device = d;
        lastProblem = '';
      }
      light.onDevice(device);
      await syncLight();
    } catch (e) {
      problem(`No se pudo consultar la asignación: ${e.message}`);
    }
  }

  // Iluminación: envía al Arduino lo que pidió la docente e informa a la
  // app lo que el Arduino confirmó.
  async function syncLight() {
    const cmd = light.commandToSend();
    if (cmd && state.port) {
      state.port.write(cmd);
      log.info(`Iluminación enviada al Arduino: ${cmd.trim()}`);
    } else if (cmd && simulate) {
      light.onAck(parseLightAck(cmd.replace('LUZ;', 'LUZOK;')));
    }
    const applied = light.toReport();
    if (applied && device) {
      try {
        await client.reportLightApplied(device, applied);
        light.markReported(applied);
        log.info(`Iluminación aplicada: ${applied.join(' / ')} %.`);
      } catch (e) {
        problem(`No se pudo informar la iluminación: ${e.message}`);
      }
    }
  }

  function onSerialLine(line) {
    const ack = parseLightAck(line);
    if (ack) {
      light.onAck(ack);
      syncLight();
      return;
    }
    agg.add(parseLine(line));
  }

  await refreshAssignment();
  setInterval(refreshAssignment, cfg.checkIntervalS * 1000);
  setInterval(() => { syncLight(); }, 3000);

  if (simulate) {
    log.warn('MODO SIMULACIÓN: se publican datos DE PRUEBA marcados como simulados.');
    state.connected = true;
    let seq = 0;
    setInterval(() => {
      const t = (22 + Math.sin(seq / 30) * 2 + Math.random() * 0.3).toFixed(1);
      const h = (45 + Math.cos(seq / 40) * 5).toFixed(1);
      const avg = Math.round(120 + Math.random() * 150);
      agg.add(parseLine(`MV1;${seq++};${t};${h};${avg};${avg + Math.round(Math.random() * 120)}`));
    }, 2000);
  } else {
    openSerial(cfg, log, onSerialLine, state);
  }

  async function flushQueue() {
    for (const item of queue.peek(20)) {
      try {
        await client.publish(device, item.summary, {
          source: simulate ? 'simulated' : 'arduino',
          updateLatest: false,
        });
        queue.remove(item.id);
      } catch (e) {
        if (e instanceof NetworkError) throw e;
        queue.failed(item.id);
        log.warn(`Resumen pendiente rechazado (${e.message}).`);
      }
    }
  }

  setInterval(async () => {
    const summary = agg.flush({ connected: state.connected });
    if (!device) return;
    const id = FirebaseClient.historyId(device.deviceId, summary);
    if (backoffMs > 0) {
      queue.push(id, summary);
      backoffMs = Math.max(0, backoffMs - cfg.publishIntervalS * 1000);
      return;
    }
    try {
      if (queue.size) await flushQueue();
      await client.publish(device, summary, { source: simulate ? 'simulated' : 'arduino' });
      log.info(
        `Publicado: ${summary.status}, ${summary.samples} muestras, `
        + `${summary.invalidSamples} inválidas${queue.size ? `, ${queue.size} pendientes` : ''}.`,
      );
      if (Date.now() > nextPurge) {
        const removed = await client.purgeOlderThan(device, Date.now() - cfg.retentionDays * 864e5);
        if (removed) log.info(`Historial: ${removed} entradas antiguas borradas.`);
        nextPurge = Date.now() + 3600e3;
      }
    } catch (e) {
      if (e instanceof NetworkError) {
        queue.push(id, summary);
        // Reintentos con espera creciente (máx. 5 min).
        backoffMs = Math.min(300000, Math.max(cfg.publishIntervalS * 1000, backoffMs * 2 || 60000));
        log.warn(`Sin internet: ${queue.size} resúmenes pendientes. Se reintentará.`);
      } else if (e instanceof PermissionError) {
        log.error('Firebase rechazó la publicación (¿sensor desvinculado?). Se revisa la asignación.');
        await refreshAssignment();
      } else if (e instanceof AuthError) {
        log.error('La sesión del puente no es válida. Ejecuta "registrar" de nuevo.');
      } else {
        log.error(`Error al publicar: ${e.message}`);
      }
    }
  }, cfg.publishIntervalS * 1000);

  log.info(`Puente en marcha: publica cada ${cfg.publishIntervalS} s. Ctrl+C para salir.`);
}

// ------------------------------------------------------------------ main

async function main() {
  if (command === 'ayuda' || flag('help')) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 12).join('\n'));
    return;
  }
  if (command === 'puertos') return listPorts();
  const cfg = loadConfig();
  const log = createLogger(path.join(dataDir, 'puente.log'));
  if (command === 'registrar') return register(cfg, log);
  if (command === 'emparejar') return pair(cfg, log);
  if (command === 'ejecutar') return run(cfg, log);
  console.error(`Comando desconocido: ${command}`);
  process.exit(2);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
