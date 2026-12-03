# Cableado y firmware (Arduino Uno)

Cableado confirmado por el equipo el 30/11/2026. Firmware:
`hardware/arduino/mi_voz_sensores/mi_voz_sensores.ino`.

**Estado:** el firmware **no se ha compilado ni cargado** en este entorno
(no hay Arduino IDE ni placa aquí). Pendiente de ejecución física: compilar,
cargar y seguir las comprobaciones de la sección 4.

## 1. Conexiones

| Componente | Pin del Arduino Uno | Notas |
|---|---|---|
| DHT22 (sensor suelto) · VCC | 5V | Pata 1 |
| DHT22 · DATA | D2 | Pata 2. **Resistencia de 10 kΩ entre DATA y 5V** (el sensor suelto no la trae) |
| DHT22 · NC | — | Pata 3, sin conectar |
| DHT22 · GND | GND | Pata 4 |
| MAX4466 · VCC | 5V | |
| MAX4466 · GND | GND | |
| MAX4466 · OUT | A0 | |
| LED 1 y LED 2 (zona 1) | D3 y D5 | Cada uno: pin → 330 Ω → pata larga (+); pata corta (−) → GND |
| LED 3 y LED 4 (zona 2) | D6 y D9 | Ídem |
| LED 5 y LED 6 (zona 3) | D10 y D11 | Ídem |

Todos los GND en común. Los seis pines de LED tienen PWM en el Uno, por eso
la intensidad es regulable.

```
5V ──┬──────────────┬───────────── VCC MAX4466
     │            [10 kΩ]
     ├── DHT22 VCC  │
     │   DHT22 DATA ┴───────────── D2
     │                    MAX4466 OUT ── A0
GND ─┴── DHT22 GND ─────────────── GND MAX4466

D3  ── 330 Ω ── LED 1 ── GND     ┐ zona 1
D5  ── 330 Ω ── LED 2 ── GND     ┘
D6  ── 330 Ω ── LED 3 ── GND     ┐ zona 2
D9  ── 330 Ω ── LED 4 ── GND     ┘
D10 ── 330 Ω ── LED 5 ── GND     ┐ zona 3
D11 ── 330 Ω ── LED 6 ── GND     ┘
```

Consumo: con 330 Ω cada LED toma unos 6–9 mA a intensidad máxima (según su
color); los seis juntos quedan muy por debajo del límite del Uno. Los LED
son una **maqueta** de la iluminación del aula: no controlan luces reales.

## 2. Qué hace el firmware

- Cada ~2 s envía `MV1;secuencia;temperatura;humedad;sonidoProm;sonidoMax`
  (`docs/SENSORES_FORMATO.md`). El sonido es la amplitud del MAX4466
  (indicador relativo, no decibeles). **No graba ni envía audio.**
- Recibe `LUZ;z1;z2;z3` (0–100 % por zona), aplica la intensidad con PWM a
  los dos LED de cada zona y responde `LUZOK;z1;z2;z3`. Cualquier otra
  línea, o valores fuera de 0–100, se ignoran.
- Al encender (y cada vez que la computadora abre el puerto, porque el Uno
  se reinicia) los LED empiezan **apagados** y avisa `LUZOK;0;0;0`. El
  puente vuelve a enviar lo que pidió la docente.
- Si un comando se pierde (p. ej. llega justo mientras se lee el DHT22), no
  hay `LUZOK` y el puente lo repite a los 3 s.

## 2b. Firmware que ya tiene el Arduino del equipo

El Arduino del equipo tiene cargado un firmware propio (JSON a 9600
baudios, 6 sectores de LED). **El puente también lo entiende**: no es
obligatorio cambiarlo. Diferencias con el firmware de Mi Voz: no envía
número de secuencia, mide un solo pico de sonido cada 2 s y confirma la luz
con la siguiente línea de mediciones (hasta 2 s). Ver
`docs/PUENTE_SENSORES.md`.

Comprobado el 03/12/2026 con `node puente.mjs probar` en esta computadora
(Uno compatible con CH340, COM6): lecturas de temperatura, humedad y sonido
recibidas, y las tres zonas de luz confirmadas por el Arduino (100/0/0,
0/100/0, 0/0/100, 50/50/50 y apagado). Que los LED se vean encendidos lo
debe confirmar una persona mirando la placa.

## 3. Cargar el firmware (opcional, para usar el de Mi Voz)

1. Arduino IDE 2 → *Herramientas → Gestor de bibliotecas* → instalar
   **DHT sensor library** (Adafruit) y aceptar **Adafruit Unified Sensor**.
2. Abrir `hardware/arduino/mi_voz_sensores/mi_voz_sensores.ino`.
3. *Herramientas → Placa → Arduino Uno*; elegir el puerto COM.
4. *Verificar* (✓) y luego *Subir* (→).
5. **Cierra el Monitor serie** antes de iniciar el puente (solo un programa
   puede usar el puerto).

## 4. Comprobaciones (pendientes de ejecución física)

| ID | Pasos | Esperado | Obtenido | Estado |
|---|---|---|---|---|
| H1 | *Verificar* en el IDE | Compila sin errores | | Pendiente de ejecución física |
| H2 | Monitor serie a 115200 | `LUZOK;0;0;0` y luego `MV1;…` cada 2 s | | Pendiente de ejecución física |
| H3 | Ver temperatura y humedad en las líneas | Valores plausibles (no `nan`) | | Pendiente de ejecución física |
| H4 | Hablar o aplaudir cerca del micrófono | Suben los dos últimos números | | Pendiente de ejecución física |
| H5 | Escribir `LUZ;100;0;0` en el Monitor (fin de línea: "Nueva línea") | Encienden LED 1 y 2; responde `LUZOK;100;0;0` | | Pendiente de ejecución física |
| H6 | `LUZ;0;50;100` | Zona 1 apagada, zona 2 a media intensidad, zona 3 al máximo | | Pendiente de ejecución física |
| H7 | `LUZ;200;0;0` | Se ignora (sin respuesta, sin cambio) | | Pendiente de ejecución física |
| H8 | Desconectar el DATA del DHT22 | Temperatura y humedad `nan`; el sonido sigue | | Pendiente de ejecución física |

Si en H5 un LED no enciende: revisa la polaridad (pata larga hacia el pin)
y la resistencia. Si H3 da `nan`: revisa la resistencia de 10 kΩ y que DATA
esté en D2.
