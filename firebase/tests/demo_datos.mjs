// Datos de demostración para ver la app contra los emuladores (no se usa en
// las pruebas). Crea una docente verificada con una clase.
//   MIVOZ_TEST_PROJECT=mi-voz-fc416 node firebase/tests/demo_datos.mjs
import { newDevice, registerVerified, createClass } from './helpers.mjs';

const phone = newDevice('demo');
const email = 'docente.demo@ejemplo.test';
const user = await registerVerified(phone, {
  email, password: 'demo-1234', name: 'Ana (demo)', role: 'docente',
});
const classId = await createClass(phone, user, '1.º A (demo)', 'Ana (demo)');
console.log(`Docente: ${email} / demo-1234 · clase ${classId}`);
await phone.close();
process.exit(0);
