// Mi Voz · Sensores del aula (Arduino Uno / Mega 2560 por USB)
//
// *** BORRADOR: LOS PINES ESTÁN PENDIENTES DE CONFIRMAR ***
// Antes de cargarlo, confirma el modelo exacto de la placa y el cableado
// real, y ajusta PIN_DHT y PIN_MIC (ver docs/HARDWARE_PENDIENTE.md).
//
// Envía por USB (115200 baudios) una línea cada ~2 s con el protocolo MV1:
//
//   MV1;<secuencia>;<temperatura °C|nan>;<humedad %|nan>;<sonidoPromPP>;<sonidoMaxPP>
//
// sonidoPromPP / sonidoMaxPP: amplitud pico a pico del MAX4466 (cuentas del
// ADC, 0–1023), promedio y máximo de ventanas de 50 ms. Es un indicador
// relativo: NO son decibeles. No se graba ni se envía audio.
//
// Biblioteca necesaria: "DHT sensor library" de Adafruit (y su dependencia
// "Adafruit Unified Sensor"), desde el Gestor de bibliotecas del IDE.

#include <DHT.h>

// ---- PENDIENTE DE CONFIRMAR con el cableado real ----
const uint8_t PIN_DHT = 2;    // DATA del DHT22 (con resistencia de 10 kΩ a 5 V si el módulo no la trae)
const uint8_t PIN_MIC = A0;   // OUT del MAX4466 (VCC a 3.3 V o 5 V, GND común)
// Los LED (verde, amarillo, rojo y ocho blancos) no se usan hasta acordar su
// función: el puente y la app no dependen de ellos.

const unsigned long INTERVALO_MS = 2000;  // El DHT22 admite 1 lectura cada 2 s.
const unsigned int VENTANA_MS = 50;       // Ventana para medir pico a pico.

DHT dht(PIN_DHT, DHT22);
unsigned long secuencia = 0;
unsigned long ultimoEnvio = 0;
unsigned long sumaPP = 0;
unsigned int ventanas = 0;
unsigned int maxPP = 0;

// Amplitud pico a pico en una ventana corta (no guarda muestras de audio).
unsigned int picoAPico() {
  unsigned int minimo = 1023;
  unsigned int maximo = 0;
  unsigned long inicio = millis();
  while (millis() - inicio < VENTANA_MS) {
    unsigned int v = analogRead(PIN_MIC);
    if (v < minimo) minimo = v;
    if (v > maximo) maximo = v;
  }
  return maximo - minimo;
}

void setup() {
  Serial.begin(115200);
  dht.begin();
}

void loop() {
  unsigned int pp = picoAPico();
  sumaPP += pp;
  ventanas++;
  if (pp > maxPP) maxPP = pp;

  if (millis() - ultimoEnvio >= INTERVALO_MS) {
    ultimoEnvio = millis();
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    unsigned int promedio = ventanas ? (unsigned int)(sumaPP / ventanas) : 0;

    Serial.print(F("MV1;"));
    Serial.print(secuencia++);
    Serial.print(';');
    if (isnan(t)) Serial.print(F("nan")); else Serial.print(t, 1);
    Serial.print(';');
    if (isnan(h)) Serial.print(F("nan")); else Serial.print(h, 1);
    Serial.print(';');
    Serial.print(promedio);
    Serial.print(';');
    Serial.println(maxPP);

    sumaPP = 0;
    ventanas = 0;
    maxPP = 0;
  }
}
