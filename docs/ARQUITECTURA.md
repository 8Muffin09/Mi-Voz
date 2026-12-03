# Arquitectura y módulos

## Visión general

```
 Teléfono del niño / familia          Teléfono docente
 (Flutter, Android)                   (Flutter, Android / web)
        │  Firebase Auth + Firestore (base "mivoz")  │
        └──────────────────┬─────────────────────────┘
                           │  reglas: firebase/firestore.rules
                           │
              Computadora del aula: programa puente (Node.js)
                           │ USB (serie 115200)
                      Arduino + DHT22 + MAX4466
```

- **Sin servidor propio ni Cloud Functions obligatorias** (plan Spark): la
  lógica que debe ser confiable (invitaciones, estados de solicitudes,
  asignación de sensores, validación de lecturas) la hacen las **reglas de
  Firestore** con la hora del servidor.
- Las Cloud Functions de `functions/` son opcionales (push con la app
  cerrada; requieren Blaze) y no se han desplegado.
- Sin nube configurada la app funciona en el dispositivo (repositorios
  locales); los sensores solo existen con la nube.

## App (Flutter, `lib/`)

Riverpod 3 (estado y dependencias) y go_router (rutas con guardas). Cada
repositorio tiene una interfaz y dos implementaciones (local y Firebase);
`lib/app/providers.dart` elige según haya nube.

| Módulo (`lib/features/`) | Responsabilidad |
|---|---|
| `authentication`, `account`, `access` | Registro, verificación de correo, inicio de sesión, cambio de perfil |
| `families`, `classes`, `invitations` | Grupos, códigos/QR, solicitudes de unión y aprobación |
| `profiles` | Perfiles infantiles, adultos vinculados, regla de avisos |
| `child`, `pictograms` | Experiencia del niño, frases, ayuda urgente con confirmación |
| `communication` | Solicitudes, cola sin conexión por cuenta, estados, sugerencias de apoyos |
| `adult`, `teacher` | Paneles y detalle de solicitud (atención, valoración, contexto ambiental) |
| `environment` | Ambiente del aula: lecturas, vigencia, umbrales, vinculación del sensor, iluminación |
| `notifications` | FCM (si está disponible) y avisos dentro de la app |
| `sensory_passport`, `strategies`, `history` | Pasaporte sensorial, estrategias y registro |
| `settings`, `welcome`, `tutorial`, `migration` | Preferencias, bienvenida, recorrido guiado, transferencia de datos locales |

`lib/models/` contiene los modelos con serialización (incluido
`environment_reading.dart`).

### Módulo de ambiente

```
environment/
├── data/environment_repository.dart      Local (sin sensores) y Firebase
├── domain/environment_status.dart        Vigencia (5 min), niveles, formato
├── application/environment_providers.dart Sensor y lectura por clase, reloj
└── presentation/environment_widgets.dart  EnvironmentCard, SensorSettingsSection,
                                           RequestEnvironmentCard
```

- Panel docente: una tarjeta "Ambiente del aula" por clase con sensor.
- Detalle de la clase: vincular, umbrales y desvincular (solo quien la
  administra, con la nube).
- Detalle de la solicitud: al abrirla una docente de la clase, se copia una
  vez el resumen ambiental más cercano (−15 / +5 min). Falla en silencio: no
  bloquea la atención.

## Datos en Firestore (principales)

| Ruta | Contenido |
|---|---|
| `users/{uid}` | Perfil del adulto (sin contraseña) |
| `families/{id}`, `classes/{id}` | Grupos y sus adultos |
| `children/{id}` | Perfil infantil; `memberUids` = lista de acceso |
| `children/{id}/communication_requests/{rid}` (+ `events/`) | Solicitudes, estados e historial inmutable; `environment` = copia del contexto |
| `group_invitations/{code}`, `join_requests/{id}` | Invitaciones y solicitudes de unión |
| `sensor_pairings/{code}` | Código temporal del puente (30 min) |
| `sensor_devices/{deviceId}` | Sensor asignado: clase, cuenta del puente, umbrales; `lighting` (pedida por una docente) y `lightingApplied` (confirmada por el Arduino) |
| `classes/{id}/environment/latest` | Último resumen |
| `classes/{id}/environment_history/{deviceId}_{ventana}` | Historial (7 días) |

## Programa puente (`tool/puente/`)

| Archivo | Función |
|---|---|
| `puente.mjs` | Comandos `puertos`, `registrar`, `emparejar`, `ejecutar [--simular]`, `probar`; anuncio como disponible (sin códigos), reconexión, intervalos, revisión de la asignación |
| `lib/protocol.mjs` | Lectura y validación de líneas `MV1` |
| `lib/lighting.mjs` | Lleva la iluminación pedida al Arduino, reintenta sin confirmación e informa lo aplicado |
| `lib/aggregate.mjs` | Resumen por ventana (medianas, sonido relativo, estado) |
| `lib/queue.mjs` | Cola sin internet (límite de tamaño y antigüedad, sin duplicados) |
| `lib/firebase.mjs` | Cliente REST de Auth y Firestore (sin SDK de administrador) |
| `lib/log.mjs` | Registro con rotación; oculta correos y tokens |

## Firmware (`hardware/arduino/mi_voz_sensores/`)

Arduino Uno: lee el DHT22 (D2) cada 2 s y la amplitud pico a pico del
MAX4466 (A0) en ventanas de 50 ms, sin guardar ni enviar audio; aplica la
iluminación de 6 LED en 3 zonas con PWM (D3+D5, D6+D9, D10+D11) cuando
recibe `LUZ;z1;z2;z3` y lo confirma con `LUZOK`. Cableado: `docs/HARDWARE.md`.

Formato completo de los datos: `docs/SENSORES_FORMATO.md`. Reglas y
permisos: `docs/REGLAS_Y_PERMISOS.md`.
