// Protocolo serie Arduino → puente (115200 baudios, una línea cada ~2 s):
//
//   MV1;<secuencia>;<temperatura °C|nan>;<humedad %|nan>;<sonidoPromPP>;<sonidoMaxPP>
//
// sonidoPromPP / sonidoMaxPP: amplitud pico a pico del MAX4466 en cuentas
// del ADC (0–1023), promedio y máximo de ventanas de 50 ms. NO son
// decibeles. El firmware nunca envía audio: solo estas dos cifras.
// Ver docs/SENSORES_FORMATO.md.

export const LIMITS = Object.freeze({
  tempMin: -40,
  tempMax: 80,
  humMin: 0,
  humMax: 100,
  adcMax: 1023,
});

/**
 * Interpreta una línea. Devuelve `{ ok: true, sample }` o
 * `{ ok: false, reason }`. Una temperatura o humedad fuera de rango se
 * descarta (null) sin invalidar el sonido, y viceversa.
 */
export function parseLine(raw) {
  const line = String(raw ?? '').trim();
  if (!line) return { ok: false, reason: 'vacía' };
  const parts = line.split(';');
  if (parts[0] !== 'MV1') return { ok: false, reason: 'no es MV1' };
  if (parts.length !== 6) return { ok: false, reason: 'campos incorrectos' };
  const seq = Number.parseInt(parts[1], 10);
  if (!Number.isInteger(seq) || seq < 0) return { ok: false, reason: 'secuencia inválida' };

  const num = (s) => {
    const v = Number(s);
    return s.trim() !== '' && Number.isFinite(v) ? v : null;
  };
  let temperatureC = num(parts[2]);
  let humidityPct = num(parts[3]);
  let soundAvgPP = num(parts[4]);
  let soundMaxPP = num(parts[5]);

  if (temperatureC !== null && (temperatureC < LIMITS.tempMin || temperatureC > LIMITS.tempMax)) {
    temperatureC = null;
  }
  if (humidityPct !== null && (humidityPct < LIMITS.humMin || humidityPct > LIMITS.humMax)) {
    humidityPct = null;
  }
  const adcOk = (v) => v !== null && Number.isInteger(v) && v >= 0 && v <= LIMITS.adcMax;
  if (!adcOk(soundAvgPP) || !adcOk(soundMaxPP) || soundAvgPP > soundMaxPP) {
    soundAvgPP = null;
    soundMaxPP = null;
  }
  if (temperatureC === null && humidityPct === null && soundAvgPP === null) {
    return { ok: false, reason: 'sin valores válidos' };
  }
  return { ok: true, sample: { seq, temperatureC, humidityPct, soundAvgPP, soundMaxPP } };
}

/** Amplitud (cuentas ADC) → indicador relativo 0–100 según la escala. */
export function relativeSound(pp, fullScale) {
  if (pp === null || pp === undefined) return null;
  const scale = Math.max(1, fullScale);
  return Math.round(Math.min(100, (100 * pp) / scale) * 10) / 10;
}

// ---------------------------------------------------------- iluminación
//
// Seis LED en tres zonas de dos (D3+D5, D6+D9, D10+D11), intensidad 0–100 %.
//   Puente → Arduino:  LUZ;<zona1>;<zona2>;<zona3>
//   Arduino → puente:  LUZOK;<zona1>;<zona2>;<zona3>   (lo que aplicó)

export const LIGHT_ZONES = 3;

/** Niveles válidos: exactamente 3 enteros 0–100. */
export function validLightLevels(levels) {
  return Array.isArray(levels) && levels.length === LIGHT_ZONES
    && levels.every((v) => Number.isInteger(v) && v >= 0 && v <= 100);
}

/** Comando para el Arduino, o `null` si los niveles no son válidos. */
export function lightCommand(levels) {
  return validLightLevels(levels) ? `LUZ;${levels.join(';')}\n` : null;
}

/** Confirmación del Arduino → niveles aplicados, o `null`. */
export function parseLightAck(raw) {
  const parts = String(raw ?? '').trim().split(';');
  if (parts[0] !== 'LUZOK' || parts.length !== LIGHT_ZONES + 1) return null;
  const levels = parts.slice(1).map((s) => (/^\d{1,3}$/.test(s) ? Number(s) : NaN));
  return validLightLevels(levels) ? levels : null;
}

export const sameLevels = (a, b) =>
  validLightLevels(a) && validLightLevels(b) && a.every((v, i) => v === b[i]);

// ------------------------------------------------- formato JSON (equipo)
//
// Firmware alternativo del equipo (9600 baudios), una línea cada ~2 s:
//   {"temperatura":28.0,"humedad":62.8,"sonido":33,"sonidoBruto":14,
//    "sector1":0, ... "sector6":0}
// Luz: comando "<sector>,<0-255>" por línea. Con 6 sectores, cada zona de
// la app son dos sectores: zona 1 = 1+2, zona 2 = 3+4, zona 3 = 5+6. Con 3
// sectores, zona = sector. El brillo de cada sector en la línea sirve de
// confirmación.

const pctToPwm = (p) => Math.round((p * 255) / 100);
const pwmToPct = (v) => Math.round((v * 100) / 255);

/**
 * Interpreta una línea JSON. Devuelve `null` si no es de este formato, o
 * `{ result, lights, sectors }`: `result` como parseLine (con secuencia
 * asignada por el puente), `lights` = niveles 0–100 por zona confirmados (o
 * null) y `sectors` = cuántos sectores de luz tiene el firmware.
 */
export function parseJsonLine(raw, seq) {
  const line = String(raw ?? '').trim();
  if (!line.startsWith('{')) return null;
  let d;
  try {
    d = JSON.parse(line);
  } catch {
    return { result: { ok: false, reason: 'JSON inválido' }, lights: null, sectors: 0 };
  }
  if (typeof d !== 'object' || d === null || !('temperatura' in d || 'sonido' in d)) {
    return { result: { ok: false, reason: 'JSON sin mediciones' }, lights: null, sectors: 0 };
  }
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  let temperatureC = n(d.temperatura);
  let humidityPct = n(d.humedad);
  let sound = n(d.sonido);
  if (temperatureC !== null && (temperatureC < LIMITS.tempMin || temperatureC > LIMITS.tempMax)) temperatureC = null;
  if (humidityPct !== null && (humidityPct < LIMITS.humMin || humidityPct > LIMITS.humMax)) humidityPct = null;
  if (sound !== null && !(Number.isInteger(sound) && sound >= 0 && sound <= LIMITS.adcMax)) sound = null;
  const result = temperatureC === null && humidityPct === null && sound === null
    ? { ok: false, reason: 'sin valores válidos' }
    : {
      ok: true,
      // El firmware mide un solo pico a pico por línea: promedio = máximo.
      sample: { seq, temperatureC, humidityPct, soundAvgPP: sound, soundMaxPP: sound },
    };

  const pwm = [];
  for (let i = 1; i <= 6 && `sector${i}` in d; i++) pwm.push(n(d[`sector${i}`]));
  const sectors = pwm.length;
  let lights = null;
  const okPwm = (v) => Number.isInteger(v) && v >= 0 && v <= 255;
  if (sectors === 6 && pwm.every(okPwm)) {
    // Una zona solo está confirmada si sus dos sectores coinciden.
    const z = [0, 2, 4].map((i) => (pwm[i] === pwm[i + 1] ? pwmToPct(pwm[i]) : null));
    lights = z.every((v) => v !== null) ? z : null;
  } else if (sectors === 3 && pwm.every(okPwm)) {
    lights = pwm.map(pwmToPct);
  }
  return { result, lights, sectors };
}

/** Comandos "<sector>,<0-255>" para el firmware JSON, o `null`. */
export function jsonLightCommand(levels, sectors = 6) {
  if (!validLightLevels(levels)) return null;
  const lines = [];
  if (sectors === 3) {
    levels.forEach((p, z) => lines.push(`${z + 1},${pctToPwm(p)}`));
  } else {
    levels.forEach((p, z) => {
      lines.push(`${2 * z + 1},${pctToPwm(p)}`, `${2 * z + 2},${pctToPwm(p)}`);
    });
  }
  return lines.join('\n') + '\n';
}
