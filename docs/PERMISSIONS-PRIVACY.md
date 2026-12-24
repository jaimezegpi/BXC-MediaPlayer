# Permisos y privacidad

**BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.**

## Principios

- Todo se procesa en el dispositivo. La biblioteca, playlists, ajustes y temas se guardan localmente
  (IndexedDB/localStorage de la WebView y preferencias de Android).
- Sin cuentas, sin anuncios, sin analítica, sin rastreadores, sin SDKs de terceros de telemetría.
- Los archivos multimedia **nunca** se suben ni se copian (se leen desde su ubicación). Solo se copian al
  almacenamiento privado las imágenes/videos que el usuario elige como fondo y las carátulas extraídas.
- Única conexión de red: consulta de versiones en `api.github.com` (desactivable) y descarga del APK de
  actualización desde GitHub Releases cuando el usuario lo acepta.
- `android:allowBackup="false"`: los datos no se suben a copias de seguridad en la nube.

## Permisos

| Permiso | Para qué | ¿Obligatorio? |
|---|---|---|
| `READ_MEDIA_AUDIO`, `READ_MEDIA_VIDEO` (Android 13+) / `READ_EXTERNAL_STORAGE` (≤ 12) | escanear la música y videos del dispositivo (MediaStore) | No: se puede importar con el selector del sistema (SAF) sin este permiso |
| `POST_NOTIFICATIONS` (Android 13+) | notificación de reproducción con controles | Recomendado |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` | servicio de reproducción en segundo plano | Sí (automático) |
| `WAKE_LOCK` | evitar que la CPU duerma mientras suena música | Sí (automático, solo durante la reproducción) |
| `INTERNET`, `ACCESS_NETWORK_STATE` | comprobar y descargar actualizaciones | Sí (automático) |
| `REQUEST_INSTALL_PACKAGES` | abrir el instalador con la actualización descargada | Lo concede el usuario la primera vez |
| `cl.bxc.mediaplayer.permission.CONTROL` (definido por la app, *dangerous*) | otras apps que el usuario autorice pueden controlar la reproducción y leer el estado | Solo para apps cliente |

La app declara visibilidad (`<queries>`) únicamente del paquete `com.bxc.minimal512` para usar su fondo si el usuario lo
elige. La copia del fondo queda en el almacenamiento privado de la app.

No se solicita micrófono (`RECORD_AUDIO`): el visualizador analiza el audio que la propia app decodifica.

## Permisos persistentes de archivos

Las carpetas y archivos elegidos con el selector del sistema quedan con permiso de lectura persistente. Al quitar una
fuente en *Biblioteca → Fuentes* se libera ese permiso.
