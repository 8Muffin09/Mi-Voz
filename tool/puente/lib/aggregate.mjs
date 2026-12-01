// Resume las muestras de una ventana (por defecto 60 s) en un solo registro.
// No se envía cada muestra a Firebase: una escritura por ventana.
import { relativeSound } from './protocol.mjs';

function median(values) {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const m = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return Math.round(m * 10) / 10;
}

export class WindowAggregator {
  constructor({ soundFullScale = 600, now = () => Date.now() } = {}) {
    this.soundFullScale = soundFullScale;
    this.now = now;
    this.reset();
  }

  reset() {
    this.windowStart = this.now();
    this.temps = [];
    this.hums = [];
    this.soundAvg = [];
    this.soundMax = [];
    this.valid = 0;
    this.invalid = 0;
    this.lastSeq = null;
    this.duplicates = 0;
    this.connectedAtSomePoint = false;
  }

  markConnected() {
    this.connectedAtSomePoint = true;
  }

  /** Muestra ya interpretada por parseLine (o `null` si la línea falló). */
  add(result) {
    this.connectedAtSomePoint = true;
    if (!result || !result.ok) {
      this.invalid += 1;
      return;
    }
    const s = result.sample;
    // Una misma secuencia repetida (eco del puerto) no se cuenta dos veces.
    if (this.lastSeq !== null && s.seq === this.lastSeq) {
      this.duplicates += 1;
      return;
    }
    this.lastSeq = s.seq;
    this.valid += 1;
    if (s.temperatureC !== null) this.temps.push(s.temperatureC);
    if (s.humidityPct !== null) this.hums.push(s.humidityPct);
    if (s.soundAvgPP !== null) {
      this.soundAvg.push(s.soundAvgPP);
      this.soundMax.push(s.soundMaxPP);
    }
  }

  /**
   * Cierra la ventana y devuelve el resumen (sin identificadores de clase,
   * que agrega quien publica). `connected`: si el puerto está abierto ahora.
   */
  flush({ connected }) {
    const end = this.now();
    const temperatureC = median(this.temps);
    const humidityPct = median(this.hums);
    const avgPP = this.soundAvg.length
      ? this.soundAvg.reduce((a, b) => a + b, 0) / this.soundAvg.length
      : null;
    const maxPP = this.soundMax.length ? Math.max(...this.soundMax) : null;
    const present = [temperatureC, humidityPct, avgPP].filter((v) => v !== null).length;
    let status;
    if (!connected && !this.connectedAtSomePoint) status = 'disconnected';
    else if (this.valid === 0) status = connected ? 'noSamples' : 'disconnected';
    else status = present === 3 ? 'ok' : 'partial';
    const summary = {
      status,
      temperatureC,
      humidityPct,
      soundLevel: relativeSound(avgPP === null ? null : Math.round(avgPP), this.soundFullScale),
      soundPeak: relativeSound(maxPP, this.soundFullScale),
      samples: this.valid,
      invalidSamples: this.invalid,
      windowStart: this.windowStart,
      measuredAt: end,
    };
    this.reset();
    this.windowStart = end;
    return summary;
  }
}
