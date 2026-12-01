// Mi Voz · Sensores e iluminación del aula (Arduino Uno por USB)
//
// Cableado confirmado (ver docs/HARDWARE.md):
//   DHT22 (sensor suelto)  DATA → D2, resistencia de 10 kΩ entre DATA y 5 V
//   MAX4466                OUT  → A0, VCC → 5 V, GND común
//   6 LED (3 zonas de 2)   D3+D5 (zona 1), D6+D9 (zona 2), D10+D11 (zona 3),
//                          cada LED con su resistencia de 330 Ω a GND
//
// Arduino → computadora (115200 baudios), una línea cada ~2 s:
//
//   MV1;<secuencia>;<temperatura °C|nan>;<humedad %|nan>;<sonidoPromPP>;<sonidoMaxPP>
//
// sonidoPromPP / sonidoMaxPP: amplitud pico a pico del MAX4466 (cuentas del
// ADC, 0–1023), promedio y máximo de ventanas de 50 ms. Es un indicador
// relativo: NO son decibeles. No se graba ni se envía audio.
//
// Computadora → Arduino (lo pide la docente en Mi Voz):
//
//   LUZ;<zona1>;<zona2>;<zona3>      intensidad 0–100 % de cada zona
//
// El Arduino responde LUZOK;<z1>;<z2>;<z3> con lo que aplicó. Al encender
// (o al abrir el puerto, que reinicia el Uno) los LED empiezan apagados.
//
// Biblioteca necesaria: "DHT sensor library" de Adafruit (y su dependencia
// "Adafruit Unified Sensor"), desde el Gestor de bibliotecas del IDE.

#include <DHT.h>

const uint8_t PIN_DHT = 2;
const uint8_t PIN_MIC = A0;

// Pines con PWM del Uno, en pares por zona.
const uint8_t ZONAS = 3;
const uint8_t PINES_LED[ZONAS][2] = {{3, 5}, {6, 9}, {10, 11}};

const unsigned long INTERVALO_MS = 2000;  // El DHT22 admite 1 lectura cada 2 s.
const unsigned int VENTANA_MS = 50;       // Ventana para medir pico a pico.

DHT dht(PIN_DHT, DHT22);
unsigned long secuencia = 0;
unsigned long ultimoEnvio = 0;
unsigned long sumaPP = 0;
unsigned int ventanas = 0;
unsigned int maxPP = 0;

uint8_t nivel[ZONAS] = {0, 0, 0};  // 0–100 %
char comando[32];
uint8_t largo = 0;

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

void aplicarLuz() {
  for (uint8_t z = 0; z < ZONAS; z++) {
    uint8_t pwm = (uint16_t)nivel[z] * 255 / 100;
    analogWrite(PINES_LED[z][0], pwm);
    analogWrite(PINES_LED[z][1], pwm);
  }
  Serial.print(F("LUZOK"));
  for (uint8_t z = 0; z < ZONAS; z++) {
    Serial.print(';');
    Serial.print(nivel[z]);
  }
  Serial.println();
}

// "LUZ;a;b;c" con a, b, c en 0–100. Cualquier otra cosa se ignora.
void interpretar(char *linea) {
  if (strncmp(linea, "LUZ;", 4) != 0) return;
  int valores[ZONAS];
  char *p = linea + 4;
  for (uint8_t z = 0; z < ZONAS; z++) {
    if (*p < '0' || *p > '9') return;
    long v = strtol(p, &p, 10);
    if (v < 0 || v > 100) return;
    valores[z] = (int)v;
    if (z < ZONAS - 1) {
      if (*p != ';') return;
      p++;
    }
  }
  if (*p != '\0') return;
  for (uint8_t z = 0; z < ZONAS; z++) nivel[z] = valores[z];
  aplicarLuz();
}

void leerComandos() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (largo > 0) {
        comando[largo] = '\0';
        interpretar(comando);
        largo = 0;
      }
    } else if (largo < sizeof(comando) - 1) {
      comando[largo++] = c;
    } else {
      largo = 0;  // Línea demasiado larga: se descarta.
    }
  }
}

void setup() {
  Serial.begin(115200);
  for (uint8_t z = 0; z < ZONAS; z++) {
    pinMode(PINES_LED[z][0], OUTPUT);
    pinMode(PINES_LED[z][1], OUTPUT);
  }
  dht.begin();
  aplicarLuz();  // Apagados, y avisa al puente con LUZOK;0;0;0.
}

void loop() {
  leerComandos();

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
