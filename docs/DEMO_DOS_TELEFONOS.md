# Guion: demostración en dos teléfonos (y sensores del aula)

**Estado: pendiente de ejecutar.** Funciona en el plan gratuito (Spark): no
requiere Blaze ni Cloud Functions. Sí requiere desplegar antes las reglas e
índices de esta entrega (`docs/PUBLICACION.md`).

Material: teléfono **A** (docente) y **B** (familia) con el mismo APK
1.0.3; dos correos reales; para la parte de ambiente, una computadora con el
puente instalado (`docs/PUENTE_SENSORES.md`) y el Arduino Uno armado y con el
firmware cargado (`docs/HARDWARE.md`). Usa nombres ficticios en capturas y videos. Anota cada
resultado en la tabla F de `docs/PRUEBAS_Y_RESULTADOS.md`; no marques como
aprobado lo que no viste.

## Antes de empezar

1. Instala el APK en A y B (`mi-voz-arm64.apk`, o `mi-voz.apk` en teléfonos
   antiguos).
2. Consola de Firebase: Authentication → Correo/contraseña habilitado;
   Firestore (base `mivoz`) con las reglas de esta entrega.
3. En A y B: *Configuración → Cuenta y sincronización* debe decir "Datos
   sincronizados".

## Parte 1: comunicación entre teléfonos

| # | Teléfono | Acción | Resultado esperado |
|---|---|---|---|
| 1 | A | Crear una cuenta → **Docente** → registrarse | "Revisa tu correo" |
| 2 | A | "Ya confirmé mi correo" **sin** abrir el correo | "Todavía no aparece confirmado" |
| 3 | A | Abrir el enlace del correo (revisar spam) → "Ya confirmé" | Panel docente |
| 4 | A | Crear clase "1.º A" → Invitar → 48 h, 1 uso → Generar | Código de 8 caracteres y QR |
| 5 | B | Crear cuenta → **Padre, madre o tutor** → confirmar correo | Panel de familia |
| 6 | B | Crear familia y el perfil infantil "Leo" | Leo en "Niños vinculados" |
| 7 | B | Vincular con una clase → escribir un código inventado | Mensaje de código inexistente |
| 8 | B | Escanear el QR de A → "1.º A" → elegir a Leo → Enviar | "Solicitud enviada…" (pendiente de aprobación) |
| 9 | A | Antes de aprobar | Leo **no** aparece en la clase |
| 10 | A | Solicitudes de incorporación → Aprobar | Leo aparece en la clase |
| 11 | B | Usar de nuevo el mismo código | "Este código ya fue utilizado" |
| 12 | B | Perfil de Leo → NECESITO → Agua → COMUNICAR (dos toques rápidos) | Una sola solicitud |
| 13 | A | Solicitudes (app abierta) | Aparece sin recargar |
| 14 | B | Ayuda urgente | Pide confirmación antes de enviar |
| 15 | A | Abrir la solicitud → "Voy en camino" | B ve "va en camino" |
| 16 | A | "Marcar como resuelta" con apoyo "Le acompañé por agua" | B ve que se resolvió |
| 17 | B | "¿Cómo te sientes ahora?" → "Me siento igual" | A ve la respuesta del alumno, aparte de su nota; "Resuelta" no se muestra como mejora |
| 18 | A | Abrir una solicitud que el niño no valoró | "Sin valoración" |
| 19 | B | Modo avión → comunicar → cerrar la app → abrir → quitar modo avión | Se envía una sola vez |
| 20 | A | Cerrar sesión y entrar con la cuenta de B | No se ven los datos de A |
| 21 | B | Adultos vinculados de Leo → retirar a la docente | A deja de ver a Leo |

## Parte 2: ambiente del aula

| # | Dónde | Acción | Resultado esperado |
|---|---|---|---|
| 22 | PC | `node puente.mjs registrar` (correo del sensor, una vez) y `node puente.mjs ejecutar` | "Arduino conectado en COMx" y "Sensor disponible como …" |
| 23 | A | Clase "1.º A" → Vincular sensor → elegir el nombre de la computadora → Vincular | "Sensor vinculado" (sin escribir códigos) |
| 24 | PC | Esperar ≈ 15 s | "Publicando para …"; publica cada minuto |
| 25 | A | Panel docente, 1–2 min después | "Ambiente del aula": temperatura, humedad, sonido "N de 100 (relativo, no dB)", "Datos recientes" |
| 26 | Aula | Hablar o aplaudir cerca del micrófono 1 min | El sonido relativo sube |
| 27 | PC | Desconectar el USB del Arduino | "Arduino desconectado"; al reconectar vuelve solo |
| 28 | PC | Quitar internet 6 min | A ve "Datos desactualizados" con la hora de la última lectura |
| 29 | B → A | Leo comunica algo; A abre la solicitud | Detalle con el contexto ambiental: "Medido a las HH:MM; solicitud a las HH:MM" |
| 30 | B | Buscar el ambiente en la cuenta de familia | No aparece |
| 31 | A | Umbrales → cambiar "sonido alto" → Guardar | Los niveles en texto cambian |
| 32 | A | Iluminación → Ajustar → "Todo al 50 %" → Aplicar | Primero "Enviando al aula…"; en ≤ 15 s los 6 LED a media intensidad y "Aplicada: …" |
| 33 | A | Zona 1 al 100 %, zona 2 apagada, zona 3 al 30 % → Aplicar | Cada par de LED cambia como se indicó |
| 34 | PC | Desconectar y reconectar el USB | Los LED se apagan al reiniciarse el Uno y vuelven solos a lo pedido |
| 35 | B | Buscar la iluminación en la cuenta de familia | No aparece |
| 36 | A | Desvincular | El puente registra que dejó de estar asignado |

Si no hay Arduino, `node puente.mjs ejecutar --simular` permite ensayar,
pero la app mostrará **"DATOS DE PRUEBA"**: no lo presentes como medición
real.

Recordatorio: las mediciones describen el ambiente; no indican cómo se
siente un niño.
