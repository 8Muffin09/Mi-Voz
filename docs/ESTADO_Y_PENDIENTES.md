# Estado del trabajo (30/11/2026)

Leyenda: **Implementado y probado (automático)** = aprobado en Dart y/o
emuladores. **Pendiente de ejecución física** = falta probarlo en teléfonos,
con el Arduino o contra el proyecto real. **Bloqueado** = necesita una
acción o un dato externo. No se indican porcentajes de avance.

**El proyecto no está terminado**: falta compilar y cargar el firmware, armar
y probar el hardware,
desplegar las reglas de esta entrega y probar el recorrido real entre
dispositivos.

## Implementado y probado (automático)

- Cuentas con verificación de correo; recuperación de contraseña.
- Invitaciones sin Cloud Functions (plan Spark): vigencia y revocación con
  hora del servidor, límite de usos, sin solicitudes ni membresías
  duplicadas, aprobación obligatoria, mensajes distintos por motivo.
- Solicitudes normales y urgentes (con confirmación), estados solo hacia
  adelante, sin duplicados, cola sin conexión por cuenta que sobrevive al
  cierre.
- Valoración del alumno (mejor / igual / peor / prefirió no responder /
  "Sin valoración") separada de las notas del adulto; sugerencias de apoyos
  basadas en el historial real, sin afirmaciones clínicas.
- Aviso al niño de que su adulto va en camino.
- Ambiente del aula: modelo de datos, reglas, programa puente (cola,
  reconexión, sin duplicados, retención, registro sin datos personales),
  pantalla con vigencia y umbrales configurables, contexto en la solicitud.
- Iluminación: 6 LED en 3 zonas ajustables desde la app (cualquier docente de
  la clase), con confirmación del Arduino y estado "en camino / aplicada".
- Firmware para Arduino Uno con el cableado confirmado (sin compilar aún).
- Pruebas: 230 Dart, 36 emuladores, 9 unitarias del puente.

## Pendiente de ejecución física

- Todo el guion F de `docs/PRUEBAS_Y_RESULTADOS.md` (dos teléfonos, puente
  con Arduino real, correos reales, cámara para QR).
- Avisos push con la app cerrada (requieren Cloud Functions → Blaze).

## Bloqueado (necesita datos o decisiones)

| Actividad | Qué falta |
|---|---|
| Firmware | Compilarlo y cargarlo en el Uno con el Arduino IDE y hacer las comprobaciones H1–H8 (`docs/HARDWARE.md`). No se pudo compilar aquí |
| Reglas e índices de esta entrega en producción | Revisarlos y ejecutar el comando de `docs/PUBLICACION.md` |
| Versión 1.0.4 descargable | Revisar y publicar el release en GitHub (comandos en `docs/PUBLICACION.md`) |
| Presupuesto | Precios reales de los componentes (`docs/PRESUPUESTO.md`) |
| Fotos (Storage) | Requiere Blaze y comprobar las reglas con base `mivoz` |
| iOS | Mac con Xcode y cuenta de Apple |
| Windows con nube | Firebase indica que en Windows es solo para desarrollo |

## Limitaciones conocidas

- El sonido es un **indicador relativo 0–100**, no decibeles. No se graba
  ni envía audio.
- Las mediciones describen el ambiente; no se usan para afirmar el estado
  de un niño. Los umbrales son orientativos.
- El Arduino necesita una **computadora encendida** con el puente; los
  teléfonos no se conectan al Arduino.
- La iluminación tarda hasta ~15 s en aplicarse (intervalo de consulta del
  puente) y no cambia si el puente o el Arduino están desconectados. Al
  reconectar el USB, el Uno se reinicia con los LED apagados y el puente
  vuelve a aplicar lo pedido. Los LED son una maqueta: no controlan luces
  reales del aula.
- Hora de medición = reloj de la PC (las reglas rechazan horas futuras o de
  hace más de un día; la app muestra también la hora de recepción del
  servidor).
- Sin bloqueo por códigos incorrectos en el plan gratuito (ver
  `docs/REGLAS_Y_PERMISOS.md`).
- El alumno actúa con la sesión del adulto que activó su perfil.
- El puente está en Node.js (no Python): es el mismo entorno que la CLI de
  Firebase y no hizo falta instalar otro lenguaje.
