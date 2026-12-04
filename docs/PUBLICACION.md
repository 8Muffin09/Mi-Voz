# Publicación (comandos preparados, NO ejecutados)

Nada de esta entrega se ha desplegado ni publicado. Revisa cada paso antes
de ejecutarlo. Proyecto: `mi-voz-fc416`; base de Firestore: `mivoz` (ya
configurada en `firebase.json`; no crear otra).

En PowerShell usa `firebase.cmd` (la política de scripts bloquea
`firebase`).

## 0. Revisar y fusionar

```powershell
git checkout entrega-final
git diff main --stat
# Tras revisarlo:
git checkout main
git merge --no-ff entrega-final
git push origin main
```

## 1. Reglas e índices de Firestore (necesario para la demo)

```powershell
firebase.cmd deploy --only firestore:rules,firestore:indexes --project mi-voz-fc416
```

Despliega `firebase/firestore.rules` (sensores, contexto ambiental) y el
índice nuevo de `environment_history`. El índice puede tardar unos minutos
en crearse; mientras tanto el contexto ambiental de las solicitudes no se
adjunta (la solicitud no se bloquea).

## 2. Reglas de Storage (solo si Storage está activado; requiere Blaze)

```powershell
firebase.cmd deploy --only storage --project mi-voz-fc416
```

Después comprueba que subir una foto de perfil funciona. Si falla, es la
limitación de las reglas de Storage con bases con nombre (ver
`docs/REGLAS_Y_PERMISOS.md`).

## 3. APK 1.0.4

Ya compilado con `tool/publicar_apk.ps1` (versión `1.0.4+5`, mismo
`applicationId`). **Firma:** no existe `android/key.properties`, así que se
firmó con la clave de depuración de esta computadora
(`%USERPROFILE%\.android\debug.keystore`), como las versiones anteriores
compiladas aquí. Para que los teléfonos acepten la actualización, compila
siempre en esta PC (o copia esa clave); si se cambia de clave, habrá que
desinstalar antes. Para Google Play se necesita una clave de publicación
(`docs/ANDROID_APK.md`). Archivos en
`build\release\`: `mi-voz.apk`, `mi-voz-arm64.apk`, `SHA256SUMS.txt`
(los nombres no cambian: la página de descarga enlaza a ellos).

Para recompilar:

```powershell
powershell -ExecutionPolicy Bypass -File tool\publicar_apk.ps1
```

## 4. Release en GitHub

Con la CLI de GitHub (`gh`):

```powershell
git tag v1.0.4
git push origin v1.0.4
gh release create v1.0.4 build\release\mi-voz-arm64.apk build\release\mi-voz.apk build\release\SHA256SUMS.txt --title "Mi Voz 1.0.4" --notes-file docs\CAMBIOS.md
```

Sin `gh`: GitHub → Releases → *Draft a new release* → etiqueta `v1.0.4` →
adjunta los tres archivos con esos nombres → *Publish release*.

## 5. Página de descarga (Hosting)

```powershell
flutter build web --release
firebase.cmd deploy --only hosting --project mi-voz-fc416
```

`web/instalar.html` ya dice "Versión 1.0.4" y enlaza a
`releases/latest/download/…`: publica el release (paso 4) **antes** de
desplegar la página.

## 6. Opcional (requiere Blaze, no activado)

```powershell
cd functions; npm install; cd ..
firebase.cmd deploy --only functions --project mi-voz-fc416
```

Solo para avisos push con la app cerrada. No se activó ningún servicio de
pago.
