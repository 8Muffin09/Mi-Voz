# Pruebas y resultados

Última ejecución: 30/11/2026. Entorno: Windows 11, Flutter 3.47.7,
Node 22.23.5, firebase-tools 14. Ninguna prueba se ejecutó en teléfonos,
con el Arduino ni contra el proyecto Firebase real.

Cuatro niveles, que **no** se sustituyen entre sí:

| Nivel | Qué valida | Resultado | Evidencia |
|---|---|---|---|
| A. Dart (`flutter test`) | Lógica, pantallas, repositorios locales, tarjetas de ambiente e iluminación | **230 aprobadas**, 3 omitidas a propósito (generan capturas solo a pedido), 0 fallidas | `docs/evidencias/flutter_test.txt` |
| B. Emuladores de Firebase (Auth + Firestore, proyecto ficticio `demo-mivoz`) | Reglas reales con varias sesiones independientes ("dispositivos"); el puente contra Firestore | **36 de 36 aprobadas** (16 recorridos + 4 avisos al niño + 8 de sensores + 8 del puente) | `docs/evidencias/emuladores.txt` |
| C. Puente, unitarias (`npm test`) | Protocolo serie, resúmenes, cola sin internet, registro sin datos personales, iluminación | **9 de 9 aprobadas** | `docs/evidencias/puente_unitarias.txt` |
| D. Físicas: dos teléfonos, Arduino y proyecto real | Recorrido completo | **Pendiente de ejecución física** | Tabla F (abajo) |

Además: `flutter build web` compila sin errores. El firmware del Arduino Uno
**no** se ha compilado: no hay Arduino IDE en este entorno (comprobaciones
H1–H8 en `docs/HARDWARE.md`).

## Cómo ejecutar

```bash
flutter analyze
flutter test

cd firebase/tests && npm install && cd ../..
cd tool/puente && npm install && npm test && cd ../..
firebase.cmd emulators:exec --project demo-mivoz --only auth,firestore "node --test --test-concurrency=1 firebase/tests/flows.test.mjs firebase/tests/child_status.test.mjs firebase/tests/sensors.test.mjs tool/puente/test/emulator.test.mjs"
```

(Requiere Java 11+ y Node 22. `demo-mivoz` no se conecta a servicios reales.)

## Matriz de criterios (niveles A–C)

| # | Funcionalidad | Condiciones y datos | Esperado | Obtenido | Estado | Evidencia |
|---|---|---|---|---|---|---|
| 1 | Registro y perfil | Correo nuevo; otra cuenta intenta escribir ese perfil | Cuenta + `users/{uid}` sin contraseña; otra cuenta rechazada; reintento no duplica | Igual | Aprobada (B) | Emulador 1, 1b |
| 2 | Verificación de correo | "Ya confirmé" sin abrir enlace; luego con enlace | Sigue sin verificar hasta abrir el enlace; el servidor exige verificación | Igual | Aprobada (A+B) | Emulador 2; `cloud_flows_test.dart` |
| 3 | Otro dispositivo / reabrir | Entrar desde otra sesión | Recupera perfil y niños autorizados | Igual | Aprobada (B) | Emulador 3 y 12 |
| 4 | Recuperar contraseña | `sendPasswordResetEmail` | Se envía el correo | Igual | Aprobada (B) | Emulador 4 |
| 5 | Invitación entre dispositivos | Familia A genera código; B lo canjea | B queda pendiente hasta aprobación; repetir no duplica | Igual | Aprobada (B) | Emulador 5 y 6 |
| 6 | Código inexistente, vencido, revocado, sin usos | Hora del servidor (`request.time`) | Rechazos distintos; mensajes distintos en la app (incl. "sin conexión") | Igual | Aprobada (A+B) | Emulador 7, 7b; `invitations_test.dart` |
| 7 | Último uso simultáneo | Dos canjes a la vez | Solo uno entra | Igual | Aprobada (B) | Emulador 7c |
| 8 | Aprobación y membresía duplicada | Doble toque; niño ya en otra clase | Una solicitud; nadie se aprueba a sí mismo; sin duplicados | Igual | Aprobada (B) | Emulador 8, 8b, 8c |
| 9 | Solicitud normal y urgente | Urgente pide confirmación | Sin confirmar no se envía | Igual | Aprobada (A) | `widget_flows_test.dart`, `stage5_test.dart` |
| 10 | Estados consistentes | Vista → En atención → Resuelta; retroceder; suplantar | Solo hacia adelante; firma con uid y hora del servidor; historial inmutable | Igual | Aprobada (A+B) | Emulador 9–16 |
| 11 | Sin duplicados y recuperación | Mismo id dos veces; cerrar y reabrir con cola | Una sola solicitud; la cola sobrevive y se envía | Igual | Aprobada (A+B) | `outbox_test.dart`; Emulador 9–16 |
| 12 | Valoración del alumno | Mejor / igual / peor / sin respuesta / valor inválido | Se guarda aparte de las notas del adulto; "Resuelta" no implica mejora; sin respuesta = "Sin valoración" | Igual | Aprobada (A+B) | `cloud_flows_test.dart`; Emulador 9–16 |
| 13 | Sugerencias de apoyos | Historial real del niño | Solo apoyos registrados para el mismo niño y situación parecida, ordenados por su valoración, con el conteo real (mejor / igual / peor); los valorados solo "peor" no se sugieren; aviso "no es una recomendación clínica" | Igual | Aprobada (A) | `support_suggestions_test.dart` |
| 14 | Cambio de cuenta | Otra cuenta en el mismo teléfono | Sin acceso a datos ni cola anteriores | Igual | Aprobada (A+B) | Emulador 13 |
| 15 | Accesos no autorizados y revocación | Docente sin vínculo; vínculo retirado | Rechazado; pierde acceso de inmediato | Igual | Aprobada (B) | Emulador 14, 15 |
| 16 | Aviso al niño "va en camino" | Cambio de estado | Aviso con el nombre del adulto; no se repite sin cambio de estado | Igual | Aprobada (B) | Emulador (child_status) 1–4 |
| S1 | Vincular sensor (sin códigos) | Anuncio del puente; anuncio suplantado; cuenta sin verificar; otra docente; uid inventado; id distinto | Solo quien administra la clase, verificada, elige un anuncio de < 30 min que se borra en el mismo lote | Igual | Aprobada (B) | Emulador S1, P1; `environment_test` |
| S2 | Lectura válida | Valores normales y faltantes como `null` | Se publica; la docente la ve; hora del servidor | Igual | Aprobada (B) | Emulador S2 |
| S3 | Lectura inválida | 150 °C, −3 %, sonido 300, estado inventado, campo "audio", hora futura | Rechazadas por el servidor | Igual | Aprobada (B+C) | Emulador S3, P3; unitaria 2 |
| S4 | Otro puente / otra clase / desvincular | — | Rechazado; tras desvincular no publica | Igual | Aprobada (B) | Emulador S4, P6, P7 |
| S5 | Sin duplicados | Reenvío de la misma ventana | Una sola entrada de historial | Igual | Aprobada (B+C) | Emulador S5, P2; unitaria 6 |
| S6 | Lectura ajena | Otra docente, anónimo | Rechazado | Igual | Aprobada (B) | Emulador S6 |
| S7 | Contexto en la solicitud | Copia exacta, cercana en el tiempo, una vez, solo docentes de la clase | Se acepta solo así | Igual | Aprobada (B) | Emulador S7 |
| S8 | Sin internet en el puente | Error de red | Queda en cola, reintenta, envía al volver sin duplicar | Igual | Aprobada (B+C) | Emulador P4; unitaria 6 |
| S9 | Retención | Entradas antiguas | El puente las borra | Igual | Aprobada (B) | Emulador P5 |
| S10 | Pantalla de ambiente | Reciente, desactualizado, sin datos, sin conexión, desconectado, faltantes, simulado | Texto en cada estado; "Sin dato" en lugar de 0; sonido "N de 100 (no dB)" | Igual | Aprobada (A) | `environment_test.dart` |
| S11 | Solicitud sin datos de ambiente | Sin sensor o sin nube | "Sin datos ambientales disponibles"; la solicitud no se bloquea | Igual | Aprobada (A) | `environment_test.dart` |
| S12 | Registro del puente | Correos y tokens en mensajes | Se ocultan | Igual | Aprobada (C) | unitaria 7 |
| S13 | Iluminación: permisos | Docente de la clase, de otra clase, puente; valores 120, 50.5, 4 zonas; firma ajena | Solo docentes de la clase piden; solo el puente asignado informa lo aplicado; inválidos rechazados | Igual | Aprobada (B) | Emulador S8, P8 |
| S14 | Iluminación: puente | Sin confirmación; reconexión del Uno | Envía `LUZ;…`, reintenta cada 3 s hasta `LUZOK`, reenvía tras reiniciar e informa lo aplicado | Igual | Aprobada (C) | unitaria 9 |
| S15 | Iluminación: pantalla | Sin ajustar, en camino, aplicada; ajustar y aplicar | Estado en texto ("Zona 3 apagada"); aviso si el puente no está activo; la petición se envía | Igual | Aprobada (A) | `environment_test.dart` |

## F. Guion de pruebas físicas (pendiente)

Ejecutar con el APK 1.0.3, las reglas de esta entrega desplegadas
(`docs/PUBLICACION.md`), dos teléfonos Android (A docente, B familia), la
computadora del aula con el puente y el Arduino conectado. Anotar lo que se
observa; no marcar como aprobado lo que no se vio. Usar nombres ficticios.

| ID | Condiciones | Pasos | Esperado | Obtenido | Estado | Evidencia |
|---|---|---|---|---|---|---|
| F1 | A y B con internet, cuentas verificadas | Recorrido de invitación (`DEMO_DOS_TELEFONOS.md` pasos 1–11) | Igual a la demo | | Pendiente de ejecución física | |
| F2 | B en el perfil del niño | Solicitud normal y urgente (confirmar) | A la recibe en tiempo real; urgente marcada | | Pendiente de ejecución física | |
| F3 | B en modo avión | Comunicar, cerrar la app, reabrir, quitar modo avión | Se envía una sola vez | | Pendiente de ejecución física | |
| F4 | A atiende | Vista → En camino → Resuelta; B valora "Me siento igual" | B ve el aviso "va en camino"; A ve la valoración separada de su nota | | Pendiente de ejecución física | |
| F5 | Firmware cargado | Monitor serie a 115200 | Líneas `MV1;…` cada 2 s con valores plausibles | | Pendiente de ejecución física | |
| F6 | Puente registrado | Puente en marcha y elegirlo en Vincular sensor desde A | A ve "Sensor vinculado"; el puente detecta la asignación | | Pendiente de ejecución física | |
| F7 | Puente ejecutando | Esperar 2 min | A ve temperatura, humedad, sonido y "Datos recientes" | | Pendiente de ejecución física | |
| F8 | — | Aplaudir / hablar cerca del micrófono durante 1 min | El sonido relativo sube respecto a silencio (no se esperan dB) | | Pendiente de ejecución física | |
| F9 | — | Desconectar el USB del Arduino | En ≤ 1 min: "Arduino desconectado"; al reconectar vuelve solo | | Pendiente de ejecución física | |
| F10 | — | Quitar internet a la PC 5 min y devolverlo | A ve "Datos desactualizados"; luego se ponen al día sin duplicados | | Pendiente de ejecución física | |
| F11 | — | Desconectar el DHT22 | Temperatura y humedad "Sin dato" (nunca 0); estado parcial | | Pendiente de ejecución física | |
| F12 | Puente con datos | B envía una solicitud; A la abre | El detalle muestra el contexto ambiental con hora medida y hora de la solicitud | | Pendiente de ejecución física | |
| F13 | — | A desvincula el sensor | El puente deja de publicar (aviso en `puente.log`) | | Pendiente de ejecución física | |
| F14 | — | B (familia) intenta ver el ambiente | No aparece la sección | | Pendiente de ejecución física | |
| F15 | A sin internet | Abrir el panel | Tarjeta "Sin conexión", sin valores inventados | | Pendiente de ejecución física | |
| F16 | Proyecto real | Correo de verificación y recuperación en Gmail | Llegan (revisar spam) | | Pendiente de ejecución física | |
| F17 | — | Escanear el QR con la cámara | Se rellena el código | | Pendiente de ejecución física | |
| F18 | Puente y Arduino conectados | A: Iluminación → "Todo al 50 %" | En ≤ 15 s los 6 LED a media intensidad; la app pasa a "Aplicada" | | Pendiente de ejecución física | |
| F19 | — | A: zona 1 100 %, zona 2 0 %, zona 3 30 % | D3+D5 al máximo, D6+D9 apagados, D10+D11 tenues | | Pendiente de ejecución física | |
| F20 | — | Desconectar y reconectar el USB | LED apagados al reiniciar; vuelven solos a lo pedido | | Pendiente de ejecución física | |
| F21 | Puente detenido | A cambia la iluminación | La app muestra "Enviando al aula…" y avisa que se aplicará al reconectar | | Pendiente de ejecución física | |
| F22 | — | Comprobaciones H1–H8 del firmware | Ver `docs/HARDWARE.md` | | Pendiente de ejecución física | |

## Errores encontrados y acción correctiva (esta entrega)

| Hallazgo | Causa | Acción |
|---|---|---|
| `storage.rules` consultaba la base `(default)` | La app usa la base `mivoz` | Ruta cambiada a `/databases/mivoz/…` (pendiente comprobar en el proyecto real) |
| "Sin respuesta" podía leerse como resultado | Etiqueta ambigua | "Sin valoración" cuando el niño no respondió; "Prefirió no responder" si eligió no hacerlo |
| La sección de sensores desplazaba la lista de alumnos en modo local | Se mostraba sin nube | Solo se muestra con la nube configurada |
| Prueba S2 fallaba a veces | Dos publicaciones en el mismo segundo comparten id de historial (la regla de no duplicar actúa, correctamente) | La prueba usa ventanas distintas |
| Errores de prueba propios al editar reglas (`$'` en reemplazos) | Script de edición | Reglas restauradas y reaplicadas; suites completas repetidas |

Hallazgos de entregas anteriores: ver el historial de git y `docs/CAMBIOS.md`.
