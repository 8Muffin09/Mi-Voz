# Cableado y firmware — PENDIENTE DE CONFIRMAR

Este documento **no es definitivo**. Falta confirmar el modelo exacto de la
placa y el cableado real. El firmware de `hardware/arduino/mi_voz_sensores/`
es un **borrador** con los pines como constantes.

## Lo que necesitamos que confirmes

1. Modelo exacto de la placa: ¿Arduino **Uno** o **Mega 2560**? ¿Original o
   compatible (chip USB CH340)?
2. ¿El DHT22 es el sensor suelto (4 patas) o un módulo (3 pines, con
   resistencia incluida)? ¿A qué pin digital está conectado su DATA?
3. ¿A qué pin analógico está el OUT del MAX4466? ¿Lo alimentan con 3.3 V o
   5 V? ¿Han movido el potenciómetro de ganancia?
4. ¿Qué función esperan para los LED verde/amarillo/rojo y los ocho blancos?
   (El puente y la app no dependen de ellos.)
5. ¿Qué sistema operativo tiene la computadora del aula y si tendrá
   internet de forma estable?

## Propuesta inicial (no conectar hasta confirmar)

| Componente | Pin propuesto | Alimentación |
|---|---|---|
| DHT22 DATA | D2 (resistencia de 10 kΩ entre DATA y 5 V si no es módulo) | 5 V y GND |
| MAX4466 OUT | A0 | 3.3 V (menos ruido) o 5 V, GND común |

Uno y Mega 2560 tienen D2 y A0, así que el borrador sirve para ambos; el
ADC es de 10 bits (0–1023) en los dos.

## Cargar el firmware (cuando se confirme)

1. Arduino IDE 2 → Gestor de bibliotecas → instalar **DHT sensor library**
   (Adafruit) y **Adafruit Unified Sensor**.
2. Abrir `hardware/arduino/mi_voz_sensores/mi_voz_sensores.ino`, ajustar
   `PIN_DHT` y `PIN_MIC`, elegir la placa y el puerto, y cargar.
3. Monitor serie a 115200: deben aparecer líneas `MV1;…` cada 2 s.

**Estado:** el firmware no se ha compilado ni cargado (no hay placa ni
Arduino IDE en este entorno). Pendiente de ejecución física.
