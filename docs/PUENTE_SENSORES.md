# Programa puente (Windows)

Lee el Arduino por USB, publica en Firebase un resumen del ambiente del
aula y lleva al Arduino la iluminación que pide la docente. Lo necesita **una computadora encendida en el aula**; los teléfonos
solo leen Firestore. Código: `tool/puente/`.

Está hecho en **Node.js** (el mismo que usa la CLI de Firebase) con la
biblioteca `serialport`. No requiere Python.

## 1. Instalar (una vez)

1. Node.js 18 o superior: <https://nodejs.org> (versión LTS).
2. En una terminal:
   ```powershell
   cd C:\proyectos\mi_voz\tool\puente
   npm install
   copy config.example.json config.json
   ```
3. Revisa `config.json`:

| Clave | Para qué | Predeterminado |
|---|---|---|
| `projectId`, `apiKey`, `databaseId` | proyecto `mi-voz-fc416`, base `mivoz` (identificadores públicos de cliente) | ya escritos |
| `puerto` | `"auto"` o el puerto, p. ej. `"COM5"` | `auto` |
| `baudios` | `"auto"` (prueba 9600 y 115200) o un valor fijo | `auto` |
| `intervaloPublicacionSegundos` | cada cuánto publicar (mín. 30) | 60 |
| `sonidoEscalaCompleta` | cuentas del ADC que equivalen a 100 | 600 |
| `retencionDias` | días de historial (1–30) | 7 |
| `intervaloLuzSegundos` | cada cuánto revisa la asignación y la iluminación pedida (mín. 5) | 15 |
| `etiqueta` | nombre de esta computadora | `Computadora del aula` |

`node puente.mjs puertos` lista los puertos serie para elegir el del
Arduino.

**Probar el Arduino sin Firebase:** `node puente.mjs probar` (o
`node puente.mjs probar --puerto COM6`). Muestra lecturas, detecta qué
firmware tiene cargado y prueba las tres zonas de luz, indicando si el
Arduino confirmó cada cambio. No publica nada.

Si Windows no muestra ningún puerto COM con una placa compatible (chip
CH340), falta el controlador **CH341SER** del fabricante (WCH).

### Firmware compatible

El puente entiende dos formatos y los detecta solo:

| Firmware | Velocidad | Mediciones | Luz |
|---|---|---|---|
| Mi Voz (`hardware/arduino/mi_voz_sensores`) | 115200 | `MV1;…` | `LUZ;z1;z2;z3` → `LUZOK;…` |
| Del equipo (JSON) | 9600 | `{"temperatura":…,"humedad":…,"sonido":…,"sector1":…}` | `sector,0–255` por línea; confirma con `sectorN` en la línea siguiente |

Con el firmware JSON de 6 sectores, cada zona de la app son dos sectores
(zona 1 = sectores 1 y 2, zona 2 = 3 y 4, zona 3 = 5 y 6). Mide un solo pico
a pico de sonido por línea, así que el promedio y el máximo coinciden.

## 2. Cuenta del puente (una vez)

```powershell
node puente.mjs registrar
```

Pide un **correo dedicado al sensor** (no el de una persona) y una
contraseña. Crea una cuenta normal de Firebase Auth: el puente **no usa
credenciales administrativas** y todo lo que escribe pasa por las reglas.
Guarda solo un token de renovación en `credenciales.json` (no la
contraseña). Ese archivo no se sube a git: protégelo como una contraseña.

## 3. Vincular con la clase

**No hay códigos que copiar.** Basta con dejar el puente en marcha
(`node puente.mjs ejecutar`, paso 4): mientras no tiene clase se anuncia
como disponible con el nombre de `config.json` (`"etiqueta"`, p. ej.
"Computadora del aula 1.º A") y renueva el anuncio cada 5 min.

La docente, en Mi Voz: **Clases → (su clase) → Vincular sensor**, elige ese
nombre en la lista y pulsa **Vincular**. La lista solo muestra puentes sin
clase anunciados en los últimos 30 min; solo quien administra la clase, con
correo verificado, puede vincular, y el anuncio se borra en el mismo paso
(nadie más puede elegirlo después). El puente detecta la asignación en
≈ 15 s y empieza a publicar.

`node puente.mjs emparejar` hace lo mismo sin publicar: se anuncia y espera
hasta 30 min a que alguien lo elija.

## 4. Ejecutar

```powershell
node puente.mjs ejecutar
```

- Reconecta el Arduino solo (si se desconecta, reintenta cada 5 s y publica
  `status: disconnected`).
- Sin internet guarda los resúmenes en `pendientes.json` y reintenta con
  espera creciente (hasta 5 min); al volver los envía sin duplicar.
- Cada 15 s revisa la asignación y la iluminación pedida: si la docente
  desvincula el sensor, deja de publicar; si pide otra iluminación, envía
  `LUZ;z1;z2;z3` al Arduino, lo repite cada 3 s hasta recibir `LUZOK` e
  informa a la app lo aplicado.
- Si el Arduino se reconecta (el Uno se reinicia con los LED apagados),
  vuelve a aplicar lo pedido.
- Registro en `puente.log` (rota a 1 MB) sin correos ni tokens.

Para probar sin Arduino: `node puente.mjs ejecutar --simular`. Publica
**datos de prueba** marcados `source: simulated`; la app los muestra como
"DATOS DE PRUEBA". No lo uses en una demostración como si fueran reales.

### Iniciar con Windows (opcional)

Programador de tareas → Crear tarea → Desencadenador "Al iniciar sesión" →
Acción: programa `node`, argumentos `puente.mjs ejecutar`, iniciar en
`C:\proyectos\mi_voz\tool\puente`.

## 5. Pruebas

```powershell
cd tool\puente
npm test                       # protocolo, resúmenes, cola, registro
```

Contra los emuladores (desde la raíz del proyecto, con
`firebase/tests/node_modules` instalado):

```powershell
firebase.cmd emulators:exec --project demo-mivoz --only auth,firestore "node --test --test-concurrency=1 tool/puente/test/emulator.test.mjs"
```

### Demostración completa en la computadora (sin tocar el proyecto real)

1. Emuladores: `firebase.cmd emulators:start --project mi-voz-fc416 --only auth,firestore`
   (solo locales; no escriben en la nube).
2. Datos ficticios: `$env:MIVOZ_TEST_PROJECT='mi-voz-fc416'; node firebase/tests/demo_datos.mjs`
   (docente `docente.demo@ejemplo.test` / `demo-1234`, clase "1.º A (demo)").
3. Puente con un `config.json` aparte que añada
   `"emuladorAuth": "127.0.0.1:9099", "emuladorFirestore": "127.0.0.1:8080"`;
   `registrar` con una cuenta ficticia y luego `ejecutar --config <ruta>`.
4. App de depuración en el emulador de Android:
   `flutter run --dart-define=MIVOZ_EMULADORES=10.0.2.2`.
5. Entrar como la docente demo → la clase → **Vincular sensor** → elegir la
   computadora → **Vincular**; en ≈ 15–30 s aparecen las lecturas y se
   puede usar **Iluminación → Ajustar**.

## 6. Problemas frecuentes

| Mensaje | Qué hacer |
|---|---|
| `Sin Arduino: no se encontró…` | Revisa el cable USB; usa `puertos` y pon el puerto en `config.json` |
| `Sensor disponible como "…"` | Normal: la docente debe elegir ese nombre en Vincular sensor |
| La lista de Vincular sensor está vacía | Revisa que el puente esté en marcha y con internet; la cuenta de la docente debe estar verificada |
| `Firebase rechazó la publicación` | El sensor se desvinculó o está desactivado |
| Iluminación "Enviando al aula" que no cambia | Revisa que el puente esté en marcha y el Arduino conectado; cierra el Monitor serie del IDE |
| `La sesión del puente no es válida` | Ejecuta `registrar` de nuevo (mismo correo) |
| `Sin internet: N pendientes` | Normal: se enviarán al volver la conexión |
