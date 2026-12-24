# Changelog — BXC-MediaPlayer

Creado por BXC Jaime A. Zegpi B.

## 1.1.1 — 2026-12-24

- **Corregido:** al elegir un video se oía pero no se abría su pantalla, porque solo se intentaba mientras aún cargaba.
  Ahora se abre cuando empieza a reproducirse. Al salir del video no vuelve a abrirse solo.
- En el reproductor, tocar la carátula de un video (o el botón *Ver video*) abre el video.
- Controles siempre visibles al pie: avance, aleatorio, anterior, reproducir/pausar, siguiente y repetir quedan fijos y
  el resto de la información se desplaza por encima. En tablet y escritorio están en el pie en todas las vistas.
- El minirreproductor incluye anterior y siguiente.

## 1.1.0 — 2026-12-24

- **Corregido:** la notificación multimedia no aparecía (la sesión no estaba registrada en el servicio). Ahora hay
  controles en la barra de notificaciones y la pantalla de bloqueo: título, artista, carátula, anterior,
  reproducir/pausar, siguiente y **detener**. Por el mismo motivo el servicio no pasaba a primer plano.
- **Corregido:** un broadcast externo PAUSE/STOP/SEEK con el servicio detenido ya no lo inicia en vano.
- Color de acento (10 colores, color libre o el del tema) aplicable sobre cualquier tema, y accesos directos
  *Colores y acento* y *Fondo* en Configuración.
- Fondo **BXC-Minimal 512**: usa el fondo del launcher (color, imagen, GIF o video, con su oscurecido y desenfoque)
  y lo sigue cuando cambia. Requiere BXC-Minimal 512 1.3.0 o superior.

## 1.0.0 — 2026-12-12

Primera versión.

- Motor nativo Media3/ExoPlayer en `MediaSessionService`: reproducción en segundo plano, notificación, pantalla de
  bloqueo, Bluetooth, auriculares, foco de audio, persistencia y reanudación.
- Importación por SAF (archivos y carpetas), MediaStore y ubicaciones externas; exclusiones, duplicados, verificación,
  reubicación y papelera.
- Biblioteca completa (canciones, videos, álbumes, artistas, géneros, carpetas, podcasts, audiolibros, favoritos,
  historial, recientes), búsqueda global incremental y filtros.
- Playlists manuales, inteligentes y automáticas; import/export M3U8 y JSON.
- Ecualizador audiofx, bass boost, virtualizador, balance, pre-amp y perfiles de salida.
- 15 visualizadores con análisis FFT real; SDK de plugins con sandbox y plugin de ejemplo.
- 8 temas BXC, editor de temas, tipografías, efectos y fondos (sólido, degradado, imagen, GIF, video, dinámico).
- 6 widgets nativos; SDK de integración (intents, deep links, receiver con permiso, ContentProvider, MediaController).
- Perfiles de rendimiento ECO / BALANCED / PERFORMANCE / CUSTOM.
- Actualización in-app desde GitHub Releases.
