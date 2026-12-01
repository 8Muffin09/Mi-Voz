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
