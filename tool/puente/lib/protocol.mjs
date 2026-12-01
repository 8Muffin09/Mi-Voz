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
