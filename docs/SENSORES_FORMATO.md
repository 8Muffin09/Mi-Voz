# Formato de datos de los sensores del aula

Cadena: **Arduino Uno (DHT22 + MAX4466) → USB → programa puente en una
computadora → Firestore (base `mivoz`) → Mi Voz**. Los teléfonos nunca se
conectan al Arduino: consultan Firestore.

Las mediciones describen el **ambiente**. No se usan para afirmar que un
niño está ansioso, incómodo o en crisis.

## 1. Línea serie (Arduino → puente)

115200 baudios, una línea cada ~2 s (el DHT22 admite 1 lectura cada 2 s):

```
MV1;<secuencia>;<temperatura °C|nan>;<humedad %|nan>;<sonidoPromPP>;<sonidoMaxPP>
```

Ejemplo: `MV1;128;23.4;51.0;140;310`

| Campo | Tipo | Validación en el puente |
|---|---|---|
| `MV1` | versión | otra cosa → línea inválida |
| secuencia | entero ≥ 0 | repetida → se ignora (no se cuenta dos veces) |
| temperatura | °C o `nan` | fuera de −40…80 → `null` |
| humedad | % o `nan` | fuera de 0…100 → `null` |
| sonidoPromPP | entero 0…1023 | amplitud pico a pico promedio (ventanas de 50 ms) |
| sonidoMaxPP | entero 0…1023 | máximo; si prom > máx o fuera de rango → ambos `null` |

**Sonido:** es la amplitud del MAX4466 en cuentas del ADC. El puente la
convierte a un **indicador relativo 0–100** con `sonidoEscalaCompleta`
(por defecto 600 cuentas = 100). **No son decibeles**: no hay un
procedimiento de calibración validado. El firmware no graba ni envía audio.

### Formato alternativo: firmware JSON del equipo (9600 baudios)

```
{"temperatura":28.00,"humedad":62.80,"sonido":33,"sonidoBruto":14,"sector1":0,…,"sector6":0}
```

`temperatura`/`humedad` pueden ser `null` (sin lectura del DHT22); `sonido`
es la amplitud pico a pico en cuentas del ADC (se usa como promedio y
máximo); `sonidoBruto` se ignora; `sectorN` es el brillo PWM 0–255 de cada
sector de LED y sirve como confirmación de la luz. Comando de luz:
`<sector>,<0–255>` por línea. Mismas validaciones de rango que `MV1`.

## 2. Resumen por ventana (puente → Firestore)

El puente no envía cada muestra. Cada `intervaloPublicacionSegundos`
(60 s por defecto, mínimo 30) publica **un** resumen:

| Campo | Significado |
|---|---|
| `deviceId`, `classId` | sensor y clase asignada |
| `status` | `ok` · `partial` (algún sensor sin datos) · `noSamples` (Arduino sin lecturas válidas) · `disconnected` (sin Arduino en el USB) |
| `source` | `arduino` · `simulated` (modo `--simular`; la app lo marca como datos de prueba) |
| `temperatureC`, `humidityPct` | mediana de la ventana, o `null` |
| `soundLevel`, `soundPeak` | relativo 0–100: promedio y máximo, o `null` |
| `samples`, `invalidSamples` | líneas válidas e inválidas |
| `windowStart`, `measuredAt` | inicio y fin de la ventana (reloj de la PC) |
| `receivedAt` | hora del **servidor** (`REQUEST_TIME`): la referencia confiable |

Rutas:

- `classes/{classId}/environment/latest` — se sobrescribe con el último.
- `classes/{classId}/environment_history/{deviceId}_{inicioVentanaUnix}` —
  se crea solo si no existe: un reintento no duplica.

Nunca se publican ceros en lugar de datos faltantes.

## 3. Reglas que lo protegen (`firebase/firestore.rules`)

- Solo publica el **puente asignado** a esa clase (`sensor_devices.bridgeUid`)
  con el sensor activo; otra cuenta u otra clase: rechazado.
- Campos y rangos validados en el servidor; campos extra (p. ej. audio)
  rechazados; `receivedAt` debe ser la hora del servidor y `measuredAt` no
  puede estar más de 5 min en el futuro ni ser de hace más de 1 día.
- Lectura: solo docentes de la clase (y el propio puente).
- El historial no se modifica: solo se crea o se borra.

## 4. Vigencia en la app

| Estado | Condición |
|---|---|
| Datos recientes | recibido hace ≤ 5 min |
| Datos desactualizados | recibido hace > 5 min (se muestra la hora de la última lectura) |
| Sensor sin datos | la clase tiene sensor pero aún no hay lecturas |
| Sin conexión | el teléfono no tiene internet |
| Arduino desconectado | `status = disconnected` |
| Sin sensores | la clase no tiene sensor: no se muestra nada y Mi Voz funciona igual |

## 5. Umbrales orientativos (configurables)

Valores predeterminados, editables por quien administra la clase en
*Clase → Ambiente del aula → Umbrales*. **No son límites clínicos ni de
salud.** Cada nivel se muestra con texto ("Bajo", "Dentro del rango",
"Moderado", "Alto"); el color solo acompaña.

| Magnitud | Bajo | Alto |
|---|---|---|
| Temperatura | < 18 °C | > 27 °C |
| Humedad | < 30 % | > 70 % |
| Sonido relativo | moderado ≥ 40 | alto ≥ 70 |

## 6. Contexto en una solicitud

Cuando una docente de la clase del niño abre la solicitud, la app copia en
`environment` el resumen medido **entre 15 min antes y 5 min después** de
que el servidor recibió la solicitud, con referencia (`entryId`). Las
reglas verifican que la copia sea idéntica al resumen y que se escriba una
sola vez. Si no hay datos: "Sin datos ambientales disponibles". Esto nunca
retrasa ni bloquea la solicitud.

## 7. Iluminación (6 LED en 3 zonas)

Zonas: 1 = D3 + D5, 2 = D6 + D9, 3 = D10 + D11. Intensidad entera 0–100 %.

| Paso | Dónde | Formato |
|---|---|---|
| La docente pide | `sensor_devices/{id}.lighting` | `{ levels: [z1, z2, z3], updatedBy, updatedAt }` |
| El puente envía (revisa cada 15 s; reenvía cada 3 s sin confirmación) | Serie → Arduino | `LUZ;z1;z2;z3` |
| El Arduino aplica y confirma | Serie → puente | `LUZOK;z1;z2;z3` (también `LUZOK;0;0;0` al arrancar) |
| El puente informa | `sensor_devices/{id}.lightingApplied` | `{ levels: [z1, z2, z3], at }` (`at` = hora del servidor) |

La app muestra "Enviando al aula…" mientras lo pedido y lo aplicado no
coinciden, y "Aplicada: Zona 1 60 % · Zona 2 30 % · Zona 3 apagada" cuando
coinciden. Las lecturas de ambiente no mueven la luz de forma automática.

## 8. Historial y consumo

- Retención: `retencionDias` (7 por defecto, máximo 30). El puente borra
  cada hora sus entradas más antiguas.
- Con 60 s: ~2 880 escrituras al día por sensor (historial + último),
  dentro del nivel gratuito de Firestore (20 000/día).
- Revisar la iluminación cada 15 s: ~5 760 lecturas al día por sensor
  (nivel gratuito: 50 000/día).
- Sin internet, el puente guarda hasta 1 440 resúmenes (≈ 1 día) en
  `pendientes.json` y descarta los de más de 23 h.
