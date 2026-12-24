# SDK de integración

**BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.**

## Qué es cada cosa

| Pieza | Qué es | Dónde corre |
|---|---|---|
| **Widget nativo** | 6 widgets de pantalla de inicio (Compact, Standard, Extended, Artwork, Minimal, BXC HUD) | Launcher; habla con `PlaybackService` vía `PendingIntent`, funciona con la app cerrada |
| **Mini-player interno** | Barra de reproducción dentro de la app | WebView |
| **Componente embebible** | Visualizador empaquetado como plugin `.bxcviz` | iframe aislado dentro de la app |
| **SDK de integración** | API para que otras apps reproduzcan, controlen y consulten estado | Intents, ContentProvider, Media3 `MediaController` |
| **Control remoto** | Notificación, pantalla de bloqueo, Bluetooth/AVRCP, auriculares, relojes, Android Auto | `MediaSession` de Media3 |

## 1. Enviar archivos para reproducir

Cualquier app puede usar “Abrir con” o “Compartir”. BXC-MediaPlayer importa los elementos (si la opción
*Recibir archivos compartidos* está activa) y los reproduce:

```java
Intent v = new Intent(Intent.ACTION_VIEW);
v.setDataAndType(uri, "audio/*");            // o video/*
v.setPackage("cl.bxc.mediaplayer");
v.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
startActivity(v);

Intent s = new Intent(Intent.ACTION_SEND_MULTIPLE);
s.setType("audio/*");
s.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
s.setPackage("cl.bxc.mediaplayer");
s.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
startActivity(s);
```

## 2. Deep links

| URI | Efecto |
|---|---|
| `bxcmedia://player` · `library` · `queue` · `visualizer` · `equalizer` · `settings` · `playlists` · `import` · `about` | abre la vista |
| `bxcmedia://search?q=texto` | abre la búsqueda |
| `bxcmedia://play` · `pause` · `toggle` · `next` · `previous` | control no destructivo |

Se pueden desactivar en *Settings → Integraciones*.

## 3. Control externo autorizado (broadcast)

La app cliente declara el permiso (Android lo muestra como permiso que el usuario debe conceder):

```xml
<uses-permission android:name="cl.bxc.mediaplayer.permission.CONTROL"/>
```

```java
// Acciones: TOGGLE, PLAY, PAUSE, NEXT, PREVIOUS, STOP, SEEK
Intent i = new Intent("cl.bxc.mediaplayer.action.SEEK");
i.setPackage("cl.bxc.mediaplayer");
i.putExtra("positionMs", 60000L);
sendBroadcast(i);
```

Limitación de Android 12+: si el servicio no está corriendo, un broadcast desde segundo plano no puede iniciar un
servicio en primer plano. Para control completo usa `MediaController` (§5).

## 4. Consultar estado y metadatos

```java
Cursor c = getContentResolver().query(
    Uri.parse("content://cl.bxc.mediaplayer.state/now_playing"), null, null, null, null);
// columnas: media_id, title, artist, album, is_playing, position_ms, duration_ms, queue_index, queue_size, updated_at
```

Requiere el mismo permiso `CONTROL` (lectura).

## 5. Control completo: Media3 MediaController (recomendado)

```gradle
implementation "androidx.media3:media3-session:1.4.1"
```

```java
SessionToken token = new SessionToken(context,
    new ComponentName("cl.bxc.mediaplayer", "cl.bxc.mediaplayer.media.PlaybackService"));
ListenableFuture<MediaController> f = new MediaController.Builder(context, token).buildAsync();
f.addListener(() -> {
    MediaController mc = f.get();
    mc.play();                     // pause(), seekToNextMediaItem(), seekTo(ms), getMediaMetadata()...
    mc.addListener(new Player.Listener() { /* onMediaMetadataChanged, onIsPlayingChanged */ });
}, ContextCompat.getMainExecutor(context));
```

`MediaController` puede iniciar la reproducción aunque la app esté cerrada (reanuda la última cola).

## 6. Abrir la app / mini-player

```java
Intent open = getPackageManager().getLaunchIntentForPackage("cl.bxc.mediaplayer");
startActivity(open);                                  // o bxcmedia://player
```

## 7. BXC-Minimal 512 (launcher)

- **Widget** `BXC-WIDGET-MEDIA` del launcher: se conecta a la `MediaSession` con las API estándar de Android
  (`MediaBrowser` + `MediaController`). Se instala desde *Widgets y actualizaciones* del launcher.
- **Fondo**: BXC-MediaPlayer lee `content://com.bxc.minimal512.wallpaper/current` (launcher 1.3.0+). Columnas:
  `type` (color, image, gif, video), `color`, `dim`, `blur`, `updated`, `mime`, `_display_name`, `_size`;
  `openFile` entrega el archivo. El launcher solo responde al paquete `cl.bxc.mediaplayer` firmado con el
  certificado oficial: **un APK de depuración no puede leer el fondo**.

## Seguridad

- Ningún canal externo permite borrar datos, leer la biblioteca completa ni acceder a archivos.
- El receiver y el ContentProvider están protegidos por un permiso *dangerous* concedido por el usuario.
- Los archivos recibidos se leen con el permiso temporal que otorga la app de origen.
