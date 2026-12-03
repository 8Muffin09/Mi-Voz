// Sincroniza la iluminación pedida en Mi Voz con la que aplicó el Arduino.
//
//   requested: lo que pidió la docente (sensor_devices.lighting.levels)
//   acked:     lo que el Arduino confirmó con LUZOK
//   reported:  lo que la app ya sabe que se aplicó (lightingApplied.levels)
//
// El Arduino Uno se reinicia al abrir el puerto (todo apagado y LUZOK;0;0;0),
// así que el comando se repite hasta recibir la confirmación, como máximo
// una vez cada `resendMs`.
import { lightCommand, sameLevels, validLightLevels } from './protocol.mjs';

export class LightSync {
  constructor({ resendMs = 3000, now = () => Date.now() } = {}) {
    this.resendMs = resendMs;
    this.now = now;
    this.requested = null;
    this.acked = null;
    this.reported = null;
    this.lastSent = -Infinity;
  }

  /** Estado del sensor leído de Firestore (o `null` si no hay asignación). */
  onDevice(device) {
    const req = device?.lighting?.levels;
    const rep = device?.lightingApplied?.levels;
    this.requested = validLightLevels(req) ? req : null;
    this.reported = validLightLevels(rep) ? rep : null;
  }

  onAck(levels) {
    if (validLightLevels(levels)) this.acked = levels;
  }

  onDisconnect() {
    this.acked = null;
    this.lastSent = -Infinity;
  }

  /**
   * Texto a escribir en el puerto serie ahora, o `null`. [format] convierte
   * los niveles al formato del firmware conectado.
   */
  commandToSend(format = lightCommand) {
    if (!this.requested || sameLevels(this.requested, this.acked)) return null;
    if (this.now() - this.lastSent < this.resendMs) return null;
    this.lastSent = this.now();
    return format(this.requested);
  }

  /** Niveles que hay que informar a la app, o `null`. */
  toReport() {
    if (!this.acked || sameLevels(this.acked, this.reported)) return null;
    return this.acked;
  }

  markReported(levels) {
    this.reported = levels;
  }
}
