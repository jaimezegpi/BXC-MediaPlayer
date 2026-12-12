# Arquitectura

**BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.**

## Visión general

```
┌──────────────────────────── WebView (Cordova) ────────────────────────────┐
│ views/*  ←  router  ←  components (shell, mini-player, listas, modales)     │
│    │                                                                       │
│ player ── library ── playlists ── visualizers ── plugins ── themes ──      │
│    │         │           │             │            │                      │
│ native bridge (bridge.js) ── IndexedDB (db.js) ── settings (localStorage)  │
└──────┬────────────────────────────────────────────────────────────────────┘
       │ cordova.exec                                     ▲ eventos (state, error, intent, frames)
┌──────▼──────────────── cordova-plugin-bxc-media (Java) ─┴─────────────────┐
│ BxcMediaPlugin ── PlaybackService (MediaSessionService + ExoPlayer)        │
│                    ├ BalanceProcessor (balance/pre-amp/ganancia)           │
│                    ├ TeeAudioProcessor → PcmTapSink (FFT 1024, 64 bandas)   │
│                    ├ AudioFx (Equalizer, BassBoost, Virtualizer)            │
│                    ├ StateStore (cola + posición persistentes)              │
│                    └ WidgetUpdater → 6 AppWidgetProviders                   │
│ MediaScanner (SAF, MediaStore, metadatos, carátulas) · VideoActivity       │
│ ControlReceiver · StateProvider · BxcFileProvider · updater (DownloadMgr)  │
└────────────────────────────────────────────────────────────────────────────┘
```

La reproducción vive por completo en el proceso nativo: la WebView solo envía órdenes y recibe estado. Por eso la
música continúa con la pantalla apagada, con la app en segundo plano o cerrada desde recientes, y los widgets,
la notificación y Bluetooth funcionan sin JavaScript.

## Módulos (www/js)

| Módulo | Archivo(s) | Responsabilidad |
|---|---|---|
| Core | `core/dom.js`, `bus.js`, `log.js`, `router.js` | utilidades DOM e iconos, bus de eventos, registro de errores, router hash |
| Settings | `core/settings.js`, `settings/performance.js` | ajustes persistentes y perfiles ECO/BALANCED/PERFORMANCE/CUSTOM |
| Storage / Database | `database/db.js` | IndexedDB: `tracks`, `playlists`, `history`, `plugins`, `kv` |
| Native bridge | `native/bridge.js` | `window.BxcMedia` en Android; motor web equivalente en navegador |
| File Manager / Import | `library/importer.js` | SAF, carpetas, MediaStore, exclusiones, duplicados, verificación, reubicación |
| Library | `library/library.js` | índice en memoria, categorías, calidad, agrupaciones, búsqueda, orden |
| Playlists | `playlists/playlists.js` | manuales, inteligentes, automáticas, M3U8/JSON |
| Player | `player/player.js` | espejo de cola/estado nativo, historial, contadores |
| Visualizers | `visualizers/engine.js`, `builtins.js` | stream de análisis, bucle de render con suspensión, 15 visualizadores |
| Plugin Manager | `plugins/manager.js`, `www/sandbox/*` | validación, instalación, sandbox, auto-desactivación |
| Themes | `themes/themes.js`, `background.js` | 8 temas + personalizados, fondos |
| Integrations | `integrations/intents.js`, `updater.js` | compartir/abrir con/deep links, actualizaciones GitHub |
| UI | `components/*`, `views/*` | shell responsive, listas virtuales, vistas |
| Diagnostics | `views/info.js` + `core/log.js` + acción nativa `diagnostics` | estado del motor, permisos, códecs, registro |

## Flujo de reproducción

1. La vista llama `player.playList(tracks, i)` → `native.setQueue(items, start)`.
2. `PlaybackService` construye `MediaItem`s, prepara ExoPlayer y emite `state` (con `queueVersion`).
3. `player.js` sincroniza la cola cuando cambia `queueVersion`, emite `player:track`/`player:state` y registra
   historial y reproducciones.
4. Notificación, pantalla de bloqueo, Bluetooth y widgets se alimentan de la `MediaSession` y de `StateStore`.
5. Al cerrar la app se guarda la cola y la posición (`queue.json` + preferencias). `onPlaybackResumption` permite
   reanudar desde el botón de Bluetooth/auriculares o la tarjeta de medios del sistema.

## Análisis de audio (visualizadores)

ExoPlayer usa un `DefaultAudioSink` con una cadena de `AudioProcessor`s: `BalanceProcessor` y un
`TeeAudioProcessor` que entrega el PCM decodificado a `PcmTapSink`. `PcmTapSink` mezcla a mono, aplica ventana de
Hann y FFT de 1024 puntos, agrupa en 64 bandas logarítmicas (30 Hz–16 kHz), calcula 128 puntos de forma de onda y
RMS, y entrega cuadros con un retraso configurable (latencia de salida, 180 ms por defecto) para sincronizar con lo
que se escucha. **No usa el micrófono** ni `Visualizer` del sistema (no requiere `RECORD_AUDIO`).

El tap solo se activa mientras haya un visualizador visible y la app esté en primer plano; en segundo plano se
detiene junto con el bucle de render, los fondos animados y los ticks de posición.

## Ecualizador

`AudioFx` adjunta `Equalizer`, `BassBoost` y `Virtualizer` al `audioSessionId` del ExoPlayer y persiste niveles en
preferencias (`bxc_fx`). Balance y pre-amp se aplican en el `BalanceProcessor` dentro del pipeline de ExoPlayer.

## Seguridad

- CSP estricta en `index.html` (`script-src 'self'`, red solo a `api.github.com`).
- Plugins de terceros: iframe `sandbox="allow-scripts"` con CSP propia sin red; solo reciben cuadros de análisis.
- Control externo: receiver y ContentProvider protegidos por el permiso `cl.bxc.mediaplayer.permission.CONTROL`
  (nivel *dangerous*: el usuario lo concede explícitamente).
- Actualizador: solo URLs de releases de este repositorio; la verificación de firma la hace Android.
- `openUrl` solo abre `https:` y `mailto:` en apps externas; la WebView no navega a sitios remotos.
