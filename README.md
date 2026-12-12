# [ BXC-MediaPlayer ]

**BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.**

Reproductor local de música y video para Android construido con **Apache Cordova** (HTML5/CSS3/JavaScript) y un
plugin nativo propio (`cordova-plugin-bxc-media`) basado en **AndroidX Media3 / ExoPlayer**. Interfaz monocromática
estilo HUD (tema por defecto **BXC Minimal**), reproducción real en segundo plano, ecualizador del sistema,
15 visualizadores que reaccionan al audio real, playlists inteligentes, 6 widgets nativos, SDK de integración y
actualización automática desde GitHub Releases.

| | |
|---|---|
| Paquete | `cl.bxc.mediaplayer` |
| Versión | 1.0.0 (versionCode 10000) |
| Android | 7.0 (API 24) o superior · target API 34 |
| Firma | APK release firmado (APK Signature Scheme v2) |
| Autor | BXC Jaime A. Zegpi B. |

## Instalación

1. Descarga `BXC-MediaPlayer.apk` desde la última versión en
   [Releases](https://github.com/jaimezegpi/BXC-MediaPlayer/releases/latest).
2. Ábrelo en el teléfono y autoriza “Instalar apps desconocidas” para el navegador o gestor de archivos.
3. Al abrir la app, el asistente inicial pide (opcionalmente) acceso a audio/video y notificaciones.

## Actualizaciones

La app consulta `https://api.github.com/repos/jaimezegpi/BXC-MediaPlayer/releases/latest` una vez al día (desactivable
en *Settings → Actualizaciones*). Si el tag del release (`vX.Y.Z`) es mayor que la versión instalada y el release
contiene un `.apk`, ofrece descargarlo con el `DownloadManager` de Android y abre el instalador del sistema. Solo se
aceptan descargas cuyo URL empiece por `https://github.com/jaimezegpi/BXC-MediaPlayer/releases/download/`, y Android
solo instala la actualización si está firmada con la **misma clave** que la versión instalada.

Para publicar una actualización: subir `version` en `config.xml` (y `android-versionCode`), compilar el APK release
firmado y crear un release `vX.Y.Z` con el APK adjunto (ver [Build Guide](BXC-MediaPlayer_Build_Guide.md) y el flujo
de GitHub Actions en `.github/workflows/release.yml`).

## Funciones

- **Reproducción**: play/pausa/stop/siguiente/anterior/seek, aleatorio, repetir uno/todo, cola reordenable,
  volumen, silencio, velocidad 0.5–2×, fade in/out, transición entre pistas (fade-through), gapless (ExoPlayer),
  temporizador de apagado (tiempo o fin de pista) y reanudación de cola/posición tras cerrar o reiniciar.
- **Segundo plano**: `MediaSessionService` en primer plano con notificación multimedia, pantalla de bloqueo,
  Bluetooth/AVRCP, botones de auriculares, foco de audio (llamadas, otras apps), pausa al desconectar auriculares,
  wake lock solo durante la reproducción. No depende del JavaScript: la WebView se pausa y la música sigue.
- **Formatos**: MP3, FLAC, WAV, AAC/M4A, OGG/Vorbis, Opus, MP4, MKV, WebM (lo que decodifique ExoPlayer y el
  dispositivo; *Diagnóstico* lista los códecs disponibles). Archivos incompatibles muestran un error claro y se
  marcan en la biblioteca.
- **Importación**: archivos sueltos o múltiples (SAF), carpetas completas con subcarpetas (permiso persistente),
  escaneo de MediaStore, ubicaciones externas (SD, USB-OTG, proveedores de documentos), carpetas excluidas,
  duplicados, archivos inaccesibles/reubicación y papelera de la biblioteca.
- **Biblioteca**: canciones, videos, álbumes, artistas, géneros, carpetas, podcasts, audiolibros, favoritos,
  historial, recientes, agregados; búsqueda global incremental, filtros de calidad, orden, selección múltiple,
  menú contextual e información del archivo.
- **Playlists**: manuales (crear, renombrar, eliminar, agregar, quitar, reordenar, reproducir, exportar/importar M3U8
  y JSON) e inteligentes por tipo, extensión, artista, álbum, género, carpeta, duración, fecha, calidad,
  reproducciones o favoritos; 8 automáticas.
- **Ecualizador**: bandas del `android.media.audiofx.Equalizer` del dispositivo, presets del sistema y BXC,
  bass boost, virtualizador, balance L/R y pre-amp (procesador de audio propio) y perfiles por auricular/salida.
- **Visualizadores** (15): Spectrum Analyzer, Waveform Oscilloscope, Circular Spectrum, Radial Wave, Minimal Bars,
  Particle, Matrix, Retro CRT, Geometric HUD, Frequency Rings, Audio Tunnel, Monochrome Glitch, Liquid Wave,
  Dot Spectrum y Sci-Fi Grid. Usan la FFT del PCM que reproduce ExoPlayer (sin micrófono ni datos aleatorios).
- **Plugins**: SDK de visualizadores (`sdk/`), paquetes `.bxcviz` validados, con huella SHA-256 y ejecutados en un
  iframe aislado sin red.
- **Apariencia**: 8 temas (BXC Minimal, Monochrome, Cyber, Terminal, Ghost, Neon, Industrial, CRT), editor de
  colores, temas propios exportables, 4 tipografías, efectos, y fondos sólido/degradado/imagen/GIF/video/dinámico.
- **Widgets nativos** (6): Compact, Standard, Extended, Artwork, Minimal y BXC HUD; funcionan con la app cerrada.
- **Integración**: abrir con / compartir, deep links `bxcmedia://`, control externo con permiso, ContentProvider de
  estado y `MediaController` de Media3. Ver [docs/INTEGRATION-SDK.md](docs/INTEGRATION-SDK.md).
- **Rendimiento**: perfiles ECO / BALANCED / PERFORMANCE / CUSTOM; el análisis de audio, visualizadores y fondos se
  detienen en segundo plano.
- **Privacidad**: todo local, sin cuentas, sin anuncios, sin analítica. Ver [docs/PERMISSIONS-PRIVACY.md](docs/PERMISSIONS-PRIVACY.md).

## Estructura

```
config.xml                    Configuración Cordova (id, versión, iconos, splash, preferencias)
www/                          Aplicación web (ES modules sin framework)
  js/core|database|library|player|playlists|visualizers|plugins|themes|settings|integrations|components|views
  css/core|components|layouts|views|themes
  sandbox/                    Runtime aislado de plugins de visualizador
  extensions/examples/        Plugin de ejemplo empaquetado (.bxcviz)
native/cordova-plugin-bxc-media/   Plugin nativo Android (Java): Media3, audiofx, SAF, MediaStore, widgets, updater
sdk/                          SDK de visualizadores: ejemplo y empaquetador
res/                          Iconos y splash (fuente SVG + PNG generados)
tools/gen-icons.js            Generador de iconos
docs/                         Arquitectura, SDKs, permisos, pruebas, créditos
```

## Documentación

- [BXC-MediaPlayer_Build_Guide.md](BXC-MediaPlayer_Build_Guide.md) — requisitos, compilación, firma, instalación.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — módulos y flujo de datos.
- [docs/INTEGRATION-SDK.md](docs/INTEGRATION-SDK.md) — integración con otras apps.
- [docs/PLUGIN-SDK.md](docs/PLUGIN-SDK.md) — crear visualizadores.
- [docs/PERMISSIONS-PRIVACY.md](docs/PERMISSIONS-PRIVACY.md) — permisos y privacidad.
- [docs/TESTING.md](docs/TESTING.md) — qué se verificó y cómo, y limitaciones conocidas.
- [docs/CREDITS.md](docs/CREDITS.md) — autoría y componentes de terceros.

## Licencia

© 2026 BXC Jaime A. Zegpi B. Todos los derechos reservados (ver [LICENSE](LICENSE)). Los componentes de terceros
conservan sus licencias (Apache-2.0, SIL OFL 1.1).
