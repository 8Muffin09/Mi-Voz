# Registro de cambios (para el informe final)

## 1.0.3 (entrega final, rama `entrega-final`, 30/11/2026)

Sin desplegar ni publicar: los comandos están en `docs/PUBLICACION.md`.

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
- Firmware borrador (DHT22 + MAX4466) con protocolo `MV1`; sin audio.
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
- 12 pruebas de Dart de ambiente, 7 de reglas de sensores, 7 del puente
  contra emuladores y 8 unitarias del puente. Totales: 227 Dart, 34
  emuladores, 8 unitarias.

### Documentación
- Nuevos: arquitectura, reglas y permisos, formato de sensores, puente,
  hardware pendiente, publicación, presupuesto (plantilla), propuesta de
  valor. Actualizados: pruebas (con guion físico), demo, estado,
  compatibilidad, configuración de Firebase.

## 1.0.2 (en `main`)
- Invitaciones sin Cloud Functions (plan Spark).
- Aviso al niño de que su adulto va en camino.
- Sugerencias de apoyos que antes le sirvieron; avatares con volumen.
- Página de descarga y script de publicación del APK.

Detalle completo: `git log`.
