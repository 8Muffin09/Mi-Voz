# Estado del trabajo (30/11/2026)

Leyenda: **Implementado y probado (automático)** = aprobado en Dart y/o
emuladores. **Pendiente de ejecución física** = falta probarlo en teléfonos,
con el Arduino o contra el proyecto real. **Bloqueado** = necesita una
acción o un dato externo. No se indican porcentajes de avance.

**El proyecto no está terminado**: falta confirmar y conectar el hardware,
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
- Pruebas: 227 Dart, 34 emuladores, 8 unitarias del puente.

## Pendiente de ejecución física

- Todo el guion F de `docs/PRUEBAS_Y_RESULTADOS.md` (dos teléfonos, puente
  con Arduino real, correos reales, cámara para QR).
- Avisos push con la app cerrada (requieren Cloud Functions → Blaze).

## Bloqueado (necesita datos o decisiones)

| Actividad | Qué falta |
|---|---|
| Firmware y cableado definitivos | Confirmar modelo de Arduino (Uno o Mega 2560) y cableado real (`docs/HARDWARE_PENDIENTE.md`) |
| Reglas e índices de esta entrega en producción | Revisarlos y ejecutar el comando de `docs/PUBLICACION.md` |
| Versión 1.0.3 descargable | Revisar y publicar el release en GitHub (comandos en `docs/PUBLICACION.md`) |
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
- Hora de medición = reloj de la PC (las reglas rechazan horas futuras o de
  hace más de un día; la app muestra también la hora de recepción del
  servidor).
- Sin bloqueo por códigos incorrectos en el plan gratuito (ver
  `docs/REGLAS_Y_PERMISOS.md`).
- El alumno actúa con la sesión del adulto que activó su perfil.
- El puente está en Node.js (no Python): es el mismo entorno que la CLI de
  Firebase y no hizo falta instalar otro lenguaje.
