// Cola de resúmenes pendientes cuando no hay internet. Se guarda en disco
// (sobrevive a reinicios), tiene tamaño máximo y descarta lo que ya no
// aceptaría el servidor (más de 23 h: las reglas rechazan mediciones de
// hace más de 1 día). El id de cada resumen (sensor + inicio de ventana)
// evita duplicados al reintentar.
import fs from 'node:fs';

export class PendingQueue {
  constructor(file, { max = 1440, maxAgeMs = 23 * 3600e3, now = () => Date.now() } = {}) {
    this.file = file;
    this.max = max;
    this.maxAgeMs = maxAgeMs;
    this.now = now;
    this.items = [];
    this.load();
  }

  load() {
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.items = Array.isArray(data) ? data : [];
    } catch {
      this.items = [];
    }
    this.prune();
  }

  save() {
    if (!this.file) return;
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.items));
    fs.renameSync(tmp, this.file);
  }

  prune() {
    const limit = this.now() - this.maxAgeMs;
    const before = this.items.length;
    this.items = this.items.filter((i) => i.summary.measuredAt >= limit);
    if (this.items.length > this.max) this.items = this.items.slice(-this.max);
    return before - this.items.length;
  }

  /** Agrega sin duplicar (mismo id = misma ventana). */
  push(id, summary) {
    if (this.items.some((i) => i.id === id)) return false;
    this.items.push({ id, summary, attempts: 0 });
    this.prune();
    this.save();
    return true;
  }

  peek(n) {
    return this.items.slice(0, n);
  }

  remove(id) {
    this.items = this.items.filter((i) => i.id !== id);
    this.save();
  }

  /** Reintentos limitados por elemento. */
  failed(id, maxAttempts = 30) {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    item.attempts += 1;
    if (item.attempts >= maxAttempts) this.items = this.items.filter((i) => i.id !== id);
    this.save();
  }

  get size() {
    return this.items.length;
  }
}
