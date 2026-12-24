# Pruebas y estado de verificación — v1.1.1

**BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.**

Este documento separa lo que **se verificó** de lo que **está implementado pero no se ha verificado en un
dispositivo Android físico**. No hubo un dispositivo ni un emulador acelerado disponible durante el desarrollo de
la v1.0.0 (el equipo de compilación no tiene la plataforma de hipervisor de Windows habilitada), por lo que todo el
comportamiento nativo en ejecución queda pendiente de prueba en teléfono.

## Verificado

| Área | Cómo | Resultado |
|---|---|---|
| Compilación nativa | `cordova build android` (debug) y `--release` con cordova-android 13, AGP 8.3, JDK 17 | ✅ todo el Java del plugin compila; sin clases duplicadas |
| Firma | `apksigner verify --print-certs` | ✅ APK Signature Scheme v2, `CN=BXC Jaime A. Zegpi B.` |
| Manifiesto | `aapt dump badging` | ✅ `cl.bxc.mediaplayer` 1.0.0 (10000), minSdk 24, target 34, etiqueta “BXC-MediaPlayer”, permisos esperados |
| UI: todas las vistas (40 rutas) | navegador con el motor web, render de cada ruta | ✅ sin errores de render ni en el registro |
| Reproducción (motor web) | WAV reales servidos localmente: reproducir, cola, mover, siguiente, seek | ✅ |
| Metadatos (motor web) | duración leída del archivo | ✅ |
| Playlists | crear, agregar, reordenar, exportar M3U8, reimportar (2/2 coincidencias), inteligente por extensión+duración | ✅ |
| Visualizadores | los 15 integrados + plugin de ejemplo recorridos con audio real (Web Audio) | ✅ sin errores; responden a la señal (bandas/energía medidas) |
| Runtime de plugins | `viz-host.js` ejecutado en Node con canvas simulado y 120 cuadros | ✅ `ready` y dibujo correcto |
| Layouts | escritorio 1280×800 y móvil 375×812 | ✅ tras corregir desbordes |

### Añadido en 1.1.1

| Área | Cómo | Resultado |
|---|---|---|
| Apertura de video | módulo real con eventos simulados (8 casos) y video WebM en el navegador | ✅ abre al empezar, también al repetir el mismo; no reabre al volver |
| Controles fijos al pie | navegador: 360×640, 375×812, 760×360, 960×600 y 1280×800 | ✅ los 5 botones visibles, también con la vista desplazada |

### Añadido en 1.1.0

| Área | Cómo | Resultado |
|---|---|---|
| Color de acento | navegador, móvil 375×812 | ✅ se aplica sobre el tema, con texto legible encima |
| Fondo del launcher (interfaz) | navegador con launcher simulado: no instalado, imagen, solo oscurecido, color, vuelta a imagen | ✅ |
| Copia del fondo en el launcher | navegador con puente simulado, imagen de 5,8 MB por bloques | ✅ bytes completos; no recopia si solo cambia el oscurecido |
| Widget del launcher | instalado desde el catálogo publicado, con sesión multimedia simulada | ✅ canción, avance y controles |

## Implementado, pendiente de verificar en dispositivo

- **1.1.1:** pantalla de video nativa (`VideoActivity`) al elegir un video y al volver de ella.
- **1.1.0:** notificación y pantalla de bloqueo con botón Detener; lectura real del fondo entre ambas apps
  (proveedor y comprobación de firma); widget del launcher contra la sesión real.

- Servicio en primer plano, notificación multimedia, pantalla de bloqueo, Bluetooth/auriculares, foco de audio y
  llamadas, pausa al desconectar auriculares, recuperación tras cierre/reinicio.
- Decodificación real de MP3/FLAC/AAC/OGG/Opus/M4A/MP4/MKV/WebM con ExoPlayer y reporte de incompatibles.
- FFT nativa (`PcmTapSink`) y su sincronía (latencia por defecto 180 ms).
- Ecualizador `audiofx`, bass boost, virtualizador, balance/pre-amp.
- SAF (archivos, carpetas, permisos persistentes), MediaStore, carátulas y metadatos con `MediaMetadataRetriever`.
- 6 widgets nativos y su funcionamiento con la app cerrada.
- Reproductor de video (`VideoActivity`), deep links, compartir/abrir con, receiver de control y ContentProvider.
- Actualizador: descarga con `DownloadManager` e instalación vía `FileProvider`.
- Sandbox de plugins dentro de la WebView de Android (el panel de navegador usado en las pruebas bloquea iframes).

### Lista de prueba manual sugerida (teléfono)

1. Instalar `BXC-MediaPlayer.apk`; completar el asistente concediendo audio/video y notificaciones.
2. Importar: escaneo del dispositivo, una carpeta (SAF) y archivos sueltos. Revisar duración, carátulas y álbumes.
3. Reproducir un álbum; bloquear pantalla 10 min; usar anterior/pausa/siguiente/detener en la notificación y en la
   pantalla de bloqueo. Detener debe cerrar la notificación; reproducir de nuevo debe recuperar la cola.
4. Conectar auriculares Bluetooth: play/pausa/siguiente desde el auricular; desconectar → debe pausar.
5. Recibir una llamada durante la reproducción → pausa y reanuda.
6. Cerrar la app desde recientes con música sonando → debe seguir; reabrir → mismo estado.
7. Reiniciar el teléfono → abrir la app → la cola y posición se recuperan.
8. Agregar cada widget; controlar con la app cerrada.
9. Visualizador a pantalla completa: verificar sincronía; ajustar latencia si es necesario.
10. Ecualizador: activar, preset, bass boost; comprobar cambio audible.
11. Probar un archivo no soportado → debe mostrar error y saltar.
12. Instalar el plugin de ejemplo → elegirlo en el visualizador.
13. Con BXC-Minimal 512 1.3.0: abrirlo una vez, elegir *Fondo → BXC-Minimal 512* en el reproductor, cambiar el fondo
    en el launcher y volver al reproductor → debe actualizarse.
14. Publicar un release posterior de prueba → *Settings → Actualizaciones* → descargar e instalar.

## Limitaciones conocidas (honestas)

- **Crossfade**: se implementa como *fade-through* (baja el volumen al final de la pista y lo sube en la
  siguiente) con un solo decodificador; no superpone dos pistas.
- **ReplayGain**: `MediaMetadataRetriever` no expone las etiquetas ReplayGain; no se aplica automáticamente. Existe
  la ganancia manual (pre-amp) y la API nativa `setTrackGain` para una futura lectura de etiquetas.
- **Control externo por broadcast** en Android 12+: si el servicio no corre, Android puede impedir iniciarlo desde
  segundo plano; usar `MediaController` (ver INTEGRATION-SDK).
- **Ecualizador**: disponibilidad y número de bandas dependen del fabricante.
- **Visualizador**: el análisis es del PCM decodificado antes de la salida; con Bluetooth la latencia real puede
  ser mayor (ajustable 0–600 ms).
- **Ubicaciones externas** (Drive, USB, SD) dependen de que el proveedor exponga documentos por SAF; los archivos
  en la nube pueden requerir descarga previa por parte del proveedor.
