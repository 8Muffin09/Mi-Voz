# Registro de cambios (para el informe final)

## 1.0.4 (04/12/2026)

Reglas de Firestore desplegadas el 04/12/2026. Requiere la app 1.0.4 y el
programa puente actualizado (`tool/puente`) para vincular sensores nuevos.

### Sensores e iluminación
- Vincular sensor **sin código de 8 caracteres**: el puente se anuncia como
  disponible y la docente lo elige de una lista (anuncios de < 30 min,
  solo cuentas verificadas; el anuncio se consume al vincular).
- El puente detecta solo la velocidad (9600 o 115200) y el formato del
  firmware (MV1 o JSON del equipo); comando `probar` para revisar el
  Arduino sin Firebase.

### Desarrollo
- `--dart-define=MIVOZ_EMULADORES=10.0.2.2` conecta la app de depuración a
  los emuladores de Firebase de la computadora (no afecta a la versión de
  publicación). `firebase/tests/demo_datos.mjs` crea una docente y una clase
  ficticias en el emulador.

## 1.0.3 (entrega final, rama `entrega-final`, 30/11/2026)

### Seguridad
- `storage.rules` consulta la base `mivoz` en lugar de `(default)`.
- Las solicitudes nuevas no pueden traer contexto ambiental inventado: solo
  una docente de la clase puede añadir una copia verificada, una vez.
- Nuevas reglas para sensores: emparejamiento temporal, asignación solo por
  quien administra la clase, publicación solo del puente asignado, lecturas
  validadas (rangos, campos, hora del servidor), lectura solo para docentes
  de la clase.

### Solicitudes y valoraciones
- "Sin valoración" cuando el alumno no respondió; "Prefirió no responder"
  cuando lo eligió. La respuesta del alumno se muestra aparte de la nota del
  adulto y "Resuelta" no se presenta como mejora.
- Las sugerencias de apoyos indican que son un registro, no una
  recomendación clínica.

### Ambiente del aula (nuevo)
- Firmware para Arduino Uno con el cableado confirmado (DHT22 en D2,
  MAX4466 en A0, 6 LED en D3/D5/D6/D9/D10/D11), protocolo `MV1`; sin audio.
- Iluminación: 6 LED en 3 zonas de dos, intensidad 0–100 % por zona desde la
  app (docentes de la clase); el puente envía `LUZ;…` y el Arduino confirma
  con `LUZOK;…`; la app muestra "Enviando al aula" o "Aplicada".
- Programa puente para Windows (`tool/puente/`): puerto configurable o
  automático, validación, reconexión, cola sin internet con reintentos
  limitados, sin duplicados, intervalo configurable, retención de 7 días,
  registro sin datos personales, cuenta propia sin credenciales de
  administrador, modo simulado marcado como prueba.
- Pantalla "Ambiente del aula" en el panel docente: temperatura, humedad,
  sonido relativo (no dB), hora de la lectura y vigencia (recientes /
  desactualizados / sin datos / sin conexión / Arduino desconectado);
  niveles en texto; umbrales orientativos configurables.
- Vincular, ajustar umbrales y desvincular el sensor desde la clase.
- Contexto ambiental en el detalle de la solicitud con hora medida y hora de
  la solicitud; "Sin datos ambientales disponibles" si no hay; nunca bloquea.

### Pruebas
- 15 pruebas de Dart de ambiente e iluminación, 8 de reglas de sensores, 8
  del puente contra emuladores y 9 unitarias del puente (incluida la iluminación).
  Totales: 230 Dart, 36 emuladores, 9 unitarias.

### Documentación
- Nuevos: arquitectura, reglas y permisos, formato de sensores, puente,
  cableado y firmware, publicación, presupuesto (plantilla), propuesta de
  valor. Actualizados: pruebas (con guion físico), demo, estado,
  compatibilidad, configuración de Firebase.

## 1.0.2 (en `main`)
- Invitaciones sin Cloud Functions (plan Spark).
- Aviso al niño de que su adulto va en camino.
- Sugerencias de apoyos que antes le sirvieron; avatares con volumen.
- Página de descarga y script de publicación del APK.

Detalle completo: `git log`.
