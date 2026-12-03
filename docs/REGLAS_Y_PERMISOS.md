# Reglas y permisos

Archivo: `firebase/firestore.rules` (base `mivoz`). Las reglas son el único
"servidor" en el plan gratuito: todo lo que debe ser confiable se valida ahí,
con la hora del servidor (`request.time`), nunca con el reloj del teléfono.
Probadas con 36 recorridos en emuladores (`docs/PRUEBAS_Y_RESULTADOS.md`).

Principios: ninguna colección es pública; ninguna credencial administrativa
en la app, el puente, el firmware ni el repositorio; ante la duda, se
rechaza.

## Quién puede qué

| Acción | Quién | Condiciones del servidor |
|---|---|---|
| Leer/escribir su perfil `users/{uid}` | El dueño | Campos y tamaños validados |
| Crear clase, familia o perfil infantil | Adulto con correo verificado | `email_verified` en el token |
| Ver un niño, sus solicitudes, pasaporte | Adultos en `memberUids` | Un rol (docente/familia) no da acceso por sí solo |
| Generar o revocar un código | Quien administra el grupo, verificado | Vigencia 48 h o 7 días; 1, 5 o 30 usos |
| Canjear un código | Adulto verificado | Existe, no vencido (`request.time`), no revocado, con usos; suma exactamente un uso y crea **una** solicitud (`uid_grupo_niño`) en el mismo lote |
| Aprobar una unión | Quien administra el grupo | No puede aprobarse a sí mismo; sin membresías duplicadas |
| Crear una solicitud del niño | Adulto vinculado | Sin `environment`; id único (reintentos no duplican) |
| Cambiar el estado | Adulto vinculado | Solo hacia adelante (nueva → vista → atendiendo → resuelta); firma con su uid y hora del servidor; `events/` inmutable |
| Valoración del niño | Adulto vinculado (sesión del niño) | Valores permitidos: mejor, igual, peor, prefirió no responder; separada de la nota del adulto |
| Copiar el contexto ambiental en una solicitud | Docente de una clase del niño | Copia exacta de una entrada del historial de esa clase, medida entre 15 min antes y 5 min después de la solicitud; solo una vez |
| Crear código de emparejamiento | Cuenta del puente (sesión propia) | Solo con su propio uid |
| Vincular un sensor | Quien administra la clase, verificado | Elige un anuncio del puente de < 30 min (`sensor_pairings/{uid del puente}`, solo lo escribe ese puente); el dispositivo es `disp_{uid}` y el anuncio se borra en el mismo lote |
| Cambiar umbrales, desactivar, desvincular | Quien administra la clase | Umbrales coherentes |
| Publicar lecturas | Solo el puente asignado y activo de esa clase | Campos y rangos fijos, sin campos extra (ni audio); `receivedAt` = hora del servidor; `measuredAt` ≤ 5 min en el futuro y ≤ 1 día atrás; historial solo de creación |
| Leer el ambiente | Docentes de la clase (y el puente) | Las familias y otras cuentas, no |
| Pedir una iluminación | Cualquier docente de la clase, verificada | Solo el campo `lighting`: 3 enteros 0–100, firmado con su uid y hora del servidor |
| Informar la iluminación aplicada | Solo el puente asignado | Solo el campo `lightingApplied`: 3 enteros 0–100 y hora del servidor; nadie más puede fingir que se aplicó |

## Mensajes distintos en la app (invitaciones)

| Situación | Mensaje |
|---|---|
| Código inexistente | "No encontramos una invitación con ese código…" |
| Vencido / revocado / sin usos | Mensaje propio de cada caso |
| Sin permiso (p. ej. correo sin verificar) | Aviso de que no está autorizado |
| Sin internet | Aviso de sin conexión, sin afirmar que el código sea inválido |

## Limitaciones conocidas

- **Sin bloqueo por intentos** en la versión gratuita: las reglas no pueden
  contar intentos fallidos. Mitigación: 8 caracteres de un alfabeto de 31
  (≈ 8,5 × 10¹¹ combinaciones), solo cuentas verificadas y no se puede
  listar invitaciones.
- La **vista previa** de un código (antes de canjearlo) muestra la vigencia
  según el reloj del teléfono; el canje sí usa la hora del servidor, y si el
  servidor lo rechaza la app muestra el motivo.
- El alumno no tiene identidad propia en el servidor: actúa con la sesión
  del adulto que activó su perfil.
- `storage.rules` usa la base `mivoz`; falta comprobar en el proyecto real
  que Storage lo admite (si no, rechaza las subidas).
- No hay App Check.
