// Acceso a Firebase con la API REST y una cuenta normal de Firebase Auth
// (la del puente). No usa credenciales administrativas: todas las
// escrituras pasan por las reglas de seguridad, que solo dejan publicar en
// la clase del sensor asignado. Funciona también contra los emuladores.

export class NetworkError extends Error {}
export class AuthError extends Error {}
export class PermissionError extends Error {}
export class AlreadyExistsError extends Error {}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode(random = Math.random) {
  let c = '';
  for (let i = 0; i < 8; i++) c += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return c;
}

// ------------------------------------------------- valores de Firestore

export function encode(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: encodeFields(value) } };
}

export function encodeFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) fields[k] = encode(v);
  return fields;
}

export function decode(v) {
  if (!v) return null;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  return null;
}

export function decodeFields(fields) {
  const o = {};
  for (const [k, v] of Object.entries(fields || {})) o[k] = decode(v);
  return o;
}

// ------------------------------------------------------------- cliente

export class FirebaseClient {
  /**
   * @param {object} cfg projectId, apiKey, databaseId y, para pruebas,
   *   authEmulator / firestoreEmulator ("127.0.0.1:9099").
   */
  constructor(cfg, { fetchImpl = globalThis.fetch, log = () => {} } = {}) {
    this.cfg = cfg;
    this.fetch = fetchImpl;
    this.log = log;
    this.idToken = null;
    this.tokenExpires = 0;
    this.refreshToken = null;
    this.uid = null;
  }

  get authBase() {
    return this.cfg.authEmulator
      ? `http://${this.cfg.authEmulator}/identitytoolkit.googleapis.com/v1`
      : 'https://identitytoolkit.googleapis.com/v1';
  }

  get tokenUrl() {
    return this.cfg.authEmulator
      ? `http://${this.cfg.authEmulator}/securetoken.googleapis.com/v1/token`
      : 'https://securetoken.googleapis.com/v1/token';
  }

  get docsBase() {
    const host = this.cfg.firestoreEmulator
      ? `http://${this.cfg.firestoreEmulator}`
      : 'https://firestore.googleapis.com';
    return `${host}/v1/projects/${this.cfg.projectId}/databases/${this.cfg.databaseId}/documents`;
  }

  docName(path) {
    return `projects/${this.cfg.projectId}/databases/${this.cfg.databaseId}/documents/${path}`;
  }

  async _request(url, { method = 'GET', body, auth = true, form = false } = {}) {
    const headers = {};
    if (auth) {
      await this.ensureToken();
      headers.Authorization = `Bearer ${this.idToken}`;
    }
    let payload;
    if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(body).toString();
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    let res;
    try {
      res = await this.fetch(url, {
        method,
        headers,
        body: payload,
        signal: AbortSignal.timeout(20000),
      });
    } catch (e) {
      throw new NetworkError(`Sin conexión con Firebase (${e.name})`);
    }
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (res.ok) return data;
    const message = data?.error?.message || data?.error?.status || `HTTP ${res.status}`;
    if (res.status === 409 || /ALREADY_EXISTS/.test(message)) throw new AlreadyExistsError(message);
    if (res.status === 403 || /PERMISSION_DENIED/.test(message)) throw new PermissionError(message);
    if (res.status === 401 || /TOKEN|PASSWORD|EMAIL|CREDENTIAL|USER_DISABLED/.test(message)) {
      throw new AuthError(message);
    }
    if (res.status >= 500 || res.status === 429) throw new NetworkError(message);
    throw new Error(message);
  }

  _setSession(d) {
    this.idToken = d.idToken || d.id_token;
    this.refreshToken = d.refreshToken || d.refresh_token;
    this.uid = d.localId || d.user_id;
    const secs = Number(d.expiresIn || d.expires_in || 3600);
    this.tokenExpires = Date.now() + (secs - 120) * 1000;
  }

  /** Crea la cuenta del puente (correo dedicado, no el de una persona). */
  async signUp(email, password) {
    const d = await this._request(`${this.authBase}/accounts:signUp?key=${this.cfg.apiKey}`, {
      method: 'POST', auth: false, body: { email, password, returnSecureToken: true },
    });
    this._setSession(d);
  }

  async signIn(email, password) {
    const d = await this._request(
      `${this.authBase}/accounts:signInWithPassword?key=${this.cfg.apiKey}`,
      { method: 'POST', auth: false, body: { email, password, returnSecureToken: true } },
    );
    this._setSession(d);
  }

  useRefreshToken(token) {
    this.refreshToken = token;
    this.tokenExpires = 0;
  }

  async ensureToken() {
    if (this.idToken && Date.now() < this.tokenExpires) return;
    if (!this.refreshToken) throw new AuthError('El puente no tiene sesión: ejecuta "registrar".');
    const d = await this._request(`${this.tokenUrl}?key=${this.cfg.apiKey}`, {
      method: 'POST', auth: false, form: true,
      body: { grant_type: 'refresh_token', refresh_token: this.refreshToken },
    });
    this._setSession(d);
  }

  // ------------------------------------------------------- operaciones

  /** Código de emparejamiento para que la docente asigne el sensor. */
  async createPairing(label) {
    for (let i = 0; i < 5; i++) {
      const code = randomCode();
      try {
        await this.commit([
          {
            update: {
              name: this.docName(`sensor_pairings/${code}`),
              fields: encodeFields({ code, bridgeUid: this.uid, label }),
            },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: false },
          },
        ]);
        return code;
      } catch (e) {
        if (!(e instanceof AlreadyExistsError) && !/FAILED_PRECONDITION|NOT_FOUND/.test(e.message)) throw e;
      }
    }
    throw new Error('No se pudo generar un código de emparejamiento.');
  }

  /** Sensor asignado a este puente (o `null`). */
  async findAssignment() {
    const rows = await this._request(`${this.docsBase}:runQuery`, {
      method: 'POST',
      body: {
        structuredQuery: {
          from: [{ collectionId: 'sensor_devices' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'bridgeUid' }, op: 'EQUAL', value: { stringValue: this.uid },
            },
          },
          limit: 1,
        },
      },
    });
    const doc = (rows || []).find((r) => r.document)?.document;
    return doc ? decodeFields(doc.fields) : null;
  }

  async commit(writes) {
    return this._request(`${this.docsBase}:commit`, { method: 'POST', body: { writes } });
  }

  _readingFields(device, summary, source) {
    return encodeFields({
      deviceId: device.deviceId,
      classId: device.classId,
      status: summary.status,
      source,
      temperatureC: summary.temperatureC,
      humidityPct: summary.humidityPct,
      soundLevel: summary.soundLevel,
      soundPeak: summary.soundPeak,
      samples: summary.samples,
      invalidSamples: summary.invalidSamples,
      windowStart: new Date(summary.windowStart),
      measuredAt: new Date(summary.measuredAt),
    });
  }

  static historyId(deviceId, summary) {
    return `${deviceId}_${Math.floor(summary.windowStart / 1000)}`;
  }

  /**
   * Publica un resumen: primero el historial (solo si no existe: reenviar no
   * duplica) y después "latest". `latest` solo se actualiza con el resumen
   * más reciente.
   */
  async publish(device, summary, { source = 'arduino', updateLatest = true } = {}) {
    const id = FirebaseClient.historyId(device.deviceId, summary);
    const fields = this._readingFields(device, summary, source);
    const stamp = [{ fieldPath: 'receivedAt', setToServerValue: 'REQUEST_TIME' }];
    let duplicate = false;
    try {
      await this.commit([
        {
          update: { name: this.docName(`classes/${device.classId}/environment_history/${id}`), fields },
          updateTransforms: stamp,
          currentDocument: { exists: false },
        },
      ]);
    } catch (e) {
      // Ya estaba guardado (reintento tras una respuesta perdida).
      if (e instanceof AlreadyExistsError || /FAILED_PRECONDITION|ALREADY_EXISTS/.test(e.message)) {
        duplicate = true;
      } else {
        throw e;
      }
    }
    if (updateLatest) {
      await this.commit([
        {
          update: { name: this.docName(`classes/${device.classId}/environment/latest`), fields },
          updateTransforms: stamp,
        },
      ]);
    }
    return { id, duplicate };
  }

  /**
   * Informa a la app qué intensidad aplicó el Arduino (confirmada con
   * LUZOK). Solo toca `lightingApplied`; la hora la pone el servidor.
   */
  async reportLightApplied(device, levels) {
    await this.commit([
      {
        update: {
          name: this.docName(`sensor_devices/${device.deviceId}`),
          fields: { lightingApplied: { mapValue: { fields: { levels: encode(levels) } } } },
        },
        updateMask: { fieldPaths: ['lightingApplied'] },
        updateTransforms: [{ fieldPath: 'lightingApplied.at', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: true },
      },
    ]);
  }

  /** Borra el historial propio más antiguo que la retención. */
  async purgeOlderThan(device, cutoffMs, limit = 200) {
    const rows = await this._request(
      `${this.docsBase}/classes/${device.classId}:runQuery`,
      {
        method: 'POST',
        body: {
          structuredQuery: {
            from: [{ collectionId: 'environment_history' }],
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
                  { fieldFilter: { field: { fieldPath: 'deviceId' }, op: 'EQUAL', value: { stringValue: device.deviceId } } },
                  { fieldFilter: { field: { fieldPath: 'measuredAt' }, op: 'LESS_THAN', value: { timestampValue: new Date(cutoffMs).toISOString() } } },
                ],
              },
            },
            limit,
          },
        },
      },
    );
    const names = (rows || []).filter((r) => r.document).map((r) => r.document.name);
    if (names.length) await this.commit(names.map((name) => ({ delete: name })));
    return names.length;
  }
}
