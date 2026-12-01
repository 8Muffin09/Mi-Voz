// Registro del puente: consola y archivo (con rotación por tamaño). Nunca
// escribe correos, contraseñas ni tokens.
import fs from 'node:fs';

const EMAIL = /[^\s@"']+@[^\s@"']+\.[^\s@"']+/g;
const TOKEN = /(eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*|AIza[\w-]{20,}|[A-Za-z0-9_-]{120,})/g;

export function redact(text) {
  return String(text).replace(EMAIL, '[correo]').replace(TOKEN, '[credencial]');
}

export function createLogger(file, { maxBytes = 1_000_000, quiet = false } = {}) {
  const write = (level, msg) => {
    const line = `${new Date().toISOString()} ${level} ${redact(msg)}`;
    if (!quiet) console.log(line);
    if (!file) return;
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > maxBytes) {
        fs.renameSync(file, `${file}.1`);
      }
      fs.appendFileSync(file, `${line}\n`);
    } catch {
      // Sin disco para el registro: se sigue funcionando.
    }
  };
  return {
    info: (m) => write('INFO ', m),
    warn: (m) => write('AVISO', m),
    error: (m) => write('ERROR', m),
  };
}
