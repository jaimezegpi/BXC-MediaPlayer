/**
 * SETTINGS hub + Playback, Storage, Performance, Integration and Library settings.
 */
import { h, icon, fmtBytes, fmtDate } from '../core/dom.js';
import { router } from '../core/router.js';
import { settings } from '../core/settings.js';
import { native } from '../native/bridge.js';
import { library } from '../library/library.js';
import { db } from '../database/db.js';
import { player } from '../player/player.js';
import { PROFILES, applyProfile, applyPerfClasses } from '../settings/performance.js';
import { pageHeader, toast, confirmDialog, modal } from '../components/ui.js';
import { rangeRow, settingSwitch, switchRow, section, linkRow, segmented, saveText, pickText } from './shared.js';

export function render(root) {
    root.append(pageHeader('Settings', 'Configuración'),
        h('div', { class: 'linklist' },
            linkRow('palette', 'Apariencia', 'Temas, colores, tipografía, fondos, efectos', () => router.go('appearance')),
            linkRow('edit', 'Colores y acento', 'Color de acento, texto, fondo e indicadores', () => router.go('theme-editor')),
            linkRow('image', 'Fondo', 'Color, imagen, video o el fondo del launcher BXC-Minimal 512', () => router.go('backgrounds')),
            linkRow('play', 'Reproducción', 'Fundidos, velocidad, temporizador, reanudación, video', () => router.go('settings-playback')),
            linkRow('eq', 'Ecualizador y audio', 'Bandas, bass, virtualizador, balance, perfiles', () => router.go('equalizer')),
            linkRow('viz', 'Visualizadores', 'Selección, sensibilidad, latencia', () => router.go('viz-select')),
            linkRow('folder', 'Biblioteca', 'Fuentes, carpetas excluidas, duplicados, categorías', () => router.go('settings-library')),
            linkRow('cpu', 'Rendimiento', 'Perfiles ECO / BALANCED / PERFORMANCE / CUSTOM', () => router.go('settings-performance')),
            linkRow('storage', 'Almacenamiento', 'Caché de carátulas, fondos, base de datos, respaldo', () => router.go('settings-storage')),
            linkRow('link', 'Integraciones', 'Deep links, compartir, widgets, control externo, SDK', () => router.go('settings-integration')),
            linkRow('puzzle', 'Plugins', 'Visualizadores de terceros', () => router.go('plugins')),
            linkRow('shield', 'Permisos y privacidad', 'Qué usa la app y por qué', () => router.go('permissions')),
            linkRow('download', 'Actualizaciones', 'Buscar nuevas versiones en GitHub', () => router.go('updates')),
            linkRow('alert', 'Diagnóstico', 'Registro de errores, estado del motor, códecs', () => router.go('diagnostics')),
            linkRow('info', 'Acerca de', 'BXC-MediaPlayer · Creado por BXC Jaime A. Zegpi B.', () => router.go('about'))));
}

export function renderPlayback(root) {
    const pb = settings.get('playback');
    const pushFades = () => { const p = settings.get('playback'); native.setFades(p.fadeIn, p.fadeOut, p.crossfade).catch(() => {}); };
    const sleepBox = h('div');
    const drawSleep = () => {
        const s = player.state;
        sleepBox.replaceChildren(
            h('div', { class: 'label', style: { marginBottom: '8px' } }, s.sleepEndOfTrack ? 'Se detendrá al final de la pista actual' : s.sleepAt ? `Se detendrá a las ${new Date(s.sleepAt).toLocaleTimeString()}` : 'Temporizador desactivado'),
            h('div', { class: 'chips' }, [[0, 'Off'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1 h 30']].map(([m, l]) =>
                h('button', { class: 'chip', on: { click: async () => { await player.sleep(m * 60000); toast(m ? `Temporizador: ${l}` : 'Temporizador desactivado'); setTimeout(drawSleep, 300); } } }, l)),
                h('button', { class: 'chip', on: { click: async () => { await player.sleep(0, true); toast('Se detendrá al final de la pista'); setTimeout(drawSleep, 300); } } }, 'Fin de pista')));
    };
    drawSleep();
    root.append(pageHeader('Reproducción', 'Playback'),
        section('Transiciones',
            rangeRow('Fade in al reproducir', { min: 0, max: 5000, step: 100, value: pb.fadeIn, format: v => (v / 1000).toFixed(1) + ' s', onChange: v => { settings.set('playback.fadeIn', v); pushFades(); } }),
            rangeRow('Fade out al pausar/detener', { min: 0, max: 5000, step: 100, value: pb.fadeOut, format: v => (v / 1000).toFixed(1) + ' s', onChange: v => { settings.set('playback.fadeOut', v); pushFades(); } }),
            rangeRow('Transición entre pistas (fundido)', { min: 0, max: 8000, step: 250, value: pb.crossfade, format: v => (v / 1000).toFixed(1) + ' s', onChange: v => { settings.set('playback.crossfade', v); pushFades(); } }),
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'La transición baja el volumen al final de una pista y lo sube al inicio de la siguiente (fade-through) con un único decodificador. Con 0 s la reproducción es gapless: ExoPlayer encadena las pistas sin silencio.')),
        section('Velocidad',
            rangeRow('Velocidad de reproducción', { min: 0.5, max: 2, step: 0.05, value: pb.speed, format: v => (+v).toFixed(2) + '×', onChange: v => player.setSpeed(v) })),
        section('Temporizador de apagado', sleepBox),
        section('Comportamiento',
            settingSwitch('playback.resume', 'Reanudar al abrir', 'Recupera la cola y la posición tras cerrar la app o reiniciar el teléfono'),
            settingSwitch('playback.autoVideo', 'Abrir video automáticamente', 'Muestra el reproductor de video al reproducir un archivo de video'),
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'La reproducción corre en un servicio en primer plano (Media3 MediaSessionService) con notificación, controles en pantalla de bloqueo, Bluetooth y auriculares. Si se desconectan los auriculares, se pausa; las llamadas y otras apps pausan o atenúan el audio.'),
            h('button', { class: 'btn btn--sm', html: icon('battery'), on: { click: () => native.batterySettings() } }, 'Excluir de optimización de batería')));
    const t = setInterval(drawSleep, 15000);
    return () => clearInterval(t);
}

export function renderLibrary(root) {
    const lib = settings.get('library');
    root.append(pageHeader('Biblioteca', 'Library settings'),
        h('div', { class: 'linklist', style: { marginBottom: '14px' } },
            linkRow('folder', 'Fuentes y carpetas', 'Carpetas indexadas, reescaneo, eliminar fuentes', () => router.go('sources', { tab: 'sources' })),
            linkRow('close', 'Carpetas excluidas', `${lib.excluded.length} reglas`, () => router.go('sources', { tab: 'excluded' })),
            linkRow('alert', 'Archivos inaccesibles', 'Detectar y reubicar archivos movidos o eliminados', () => router.go('sources', { tab: 'missing' })),
            linkRow('trash', 'Papelera de la biblioteca', 'Recuperar elementos quitados', () => router.go('sources', { tab: 'trash' })),
            linkRow('layers', 'Duplicados', 'Revisar pistas duplicadas', () => router.go('sources', { tab: 'dups' }))),
        section('Importación',
            settingSwitch('library.skipDuplicates', 'Omitir duplicados al importar', 'Detecta mismo título, artista y duración'),
            settingSwitch('library.autoCategorize', 'Categorizar automáticamente', 'Podcasts y audiolibros por género, carpeta o duración', () => library.recategorize()),
            rangeRow('Duración mínima para indexar', { min: 0, max: 120, step: 5, value: Math.round(lib.minDurationMs / 1000), format: v => v ? v + ' s' : 'Sin mínimo', onChange: v => settings.set('library.minDurationMs', v * 1000) }),
            rangeRow('Considerar podcast/audiolibro desde', { min: 5, max: 90, step: 5, value: Math.round(lib.podcastMinMs / 60000), format: v => v + ' min', onChange: v => { settings.set('library.podcastMinMs', v * 60000); library.recategorize(); } })));
}

export function renderPerformance(root) {
    const draw = () => {
        root.innerHTML = '';
        const perf = settings.get('perf');
        const custom = () => { if (settings.get('profile') !== 'custom') settings.set('profile', 'custom'); };
        root.append(pageHeader('Rendimiento', 'Performance profiles'),
            segmented(Object.entries(PROFILES).map(([k, p]) => [k, p.label]), settings.get('profile'), v => { applyProfile(v); draw(); }),
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-s)' } }, PROFILES[settings.get('profile')].desc),
            section('Parámetros',
                rangeRow('FPS de la interfaz / visualizador', { min: 10, max: 60, step: 5, value: perf.fps, format: v => v + ' fps', onChange: v => { custom(); settings.set('perf.fps', v); } }),
                rangeRow('FPS del análisis de audio', { min: 10, max: 60, step: 5, value: perf.vizFps, format: v => v + ' fps', onChange: v => { custom(); settings.set('perf.vizFps', v); } }),
                rangeRow('Resolución de los canvas', { min: 0.75, max: 3, step: 0.25, value: perf.dpr, format: v => (+v).toFixed(2) + '×', onChange: v => { custom(); settings.set('perf.dpr', v); } }),
                switchRow('Animaciones de interfaz', null, perf.animations, v => { custom(); settings.set('perf.animations', v); applyPerfClasses(); }),
                switchRow('Fondos animados', 'GIF, video y fondos dinámicos', perf.bgAnimated, v => { custom(); settings.set('perf.bgAnimated', v); }),
                switchRow('Desenfoques (blur)', null, perf.blur, v => { custom(); settings.set('perf.blur', v); applyPerfClasses(); }),
                switchRow('Forma de onda en el reproductor', null, perf.waveform, v => { custom(); settings.set('perf.waveform', v); })),
            section('Segundo plano',
                h('p', { class: 'dim', style: { fontSize: 'var(--fs-s)', marginTop: 0 } }, 'Con la app en segundo plano o la pantalla apagada se detienen: el análisis FFT, los visualizadores, los fondos animados y los ticks de posición. Solo sigue activo el servicio nativo de reproducción.'),
                h('button', { class: 'btn btn--sm', html: icon('battery'), on: { click: () => native.batterySettings() } }, 'Ajustes de batería del sistema')));
    };
    draw();
}

export async function renderStorage(root) {
    const info = h('dl', { class: 'kv' });
    const refresh = async () => {
        const s = await native.storageInfo().catch(() => ({}));
        const st = library.stats();
        let est = null;
        try { est = await navigator.storage?.estimate?.(); } catch { /* ignore */ }
        info.replaceChildren(
            h('dt', {}, 'Elementos'), h('dd', {}, `${library.size} (${st.removed} en papelera)`),
            h('dt', {}, 'Tamaño de la multimedia'), h('dd', {}, fmtBytes(st.bytes) + ' (no se copia: se lee desde su ubicación)'),
            h('dt', {}, 'Caché de carátulas'), h('dd', {}, fmtBytes(s.artBytes || 0)),
            h('dt', {}, 'Fondos personalizados'), h('dd', {}, fmtBytes(s.bgBytes || 0)),
            h('dt', {}, 'Caché temporal'), h('dd', {}, fmtBytes(s.cacheBytes || 0)),
            h('dt', {}, 'Base de datos (web)'), h('dd', {}, est ? fmtBytes(est.usage || 0) : '—'),
            h('dt', {}, 'Espacio libre'), h('dd', {}, s.freeBytes ? fmtBytes(s.freeBytes) : '—'));
    };
    await refresh();
    root.append(pageHeader('Almacenamiento', 'Storage'),
        section('Uso', info),
        section('Mantenimiento',
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                h('button', { class: 'btn btn--sm', html: icon('trash'), on: { click: async () => { await native.clearArtCache(); await library.updateMany(library.all({ includeRemoved: true }).map(t => t.id), { art: '', artPath: '', enriched: false }); toast('Caché de carátulas borrada; se regenerará al indexar'); refresh(); } } }, 'Borrar caché de carátulas'),
                h('button', { class: 'btn btn--sm', html: icon('trash'), on: { click: async () => { const ids = library.removed().map(t => t.id); if (!ids.length) return toast('La papelera está vacía'); if (await confirmDialog('Vaciar papelera', `${ids.length} elementos se quitarán definitivamente de la biblioteca (los archivos no se borran del dispositivo).`, { ok: 'Vaciar', danger: true })) { await library.purge(ids); refresh(); } } } }, 'Vaciar papelera'),
                h('button', { class: 'btn btn--sm', html: icon('clock'), on: { click: async () => { if (await confirmDialog('Borrar historial', 'Se borrará el historial de reproducción.', { ok: 'Borrar', danger: true })) library.clearHistory(); } } }, 'Borrar historial'))),
        section('Respaldo',
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)', marginTop: 0 } }, 'Exporta ajustes, temas, playlists y metadatos editados a un archivo JSON local. No incluye los archivos multimedia.'),
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                h('button', { class: 'btn btn--sm', html: icon('export'), on: { click: exportBackup } }, 'Exportar respaldo'),
                h('button', { class: 'btn btn--sm', html: icon('import'), on: { click: importBackup } }, 'Restaurar respaldo'))),
        section('Restablecer',
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                h('button', { class: 'btn btn--sm', on: { click: async () => { if (await confirmDialog('Restablecer ajustes', 'Los ajustes y la apariencia vuelven a sus valores por defecto. La biblioteca y las playlists se mantienen.', { ok: 'Restablecer', danger: true })) { settings.reset(); toast('Ajustes restablecidos'); router.refresh(); } } } }, 'Restablecer ajustes'),
                h('button', { class: 'btn btn--sm btn--danger', on: { click: async () => { if (await confirmDialog('Borrar biblioteca', 'Se eliminará el índice de la biblioteca (pistas, contadores, favoritos). Tus archivos multimedia NO se borran.', { ok: 'Borrar índice', danger: true })) { await library.clearAll(); toast('Biblioteca borrada'); } } } }, 'Borrar índice de biblioteca'))));
}

async function exportBackup() {
    const data = {
        format: 'bxc-backup', version: 1, app: 'BXC-MediaPlayer', author: 'BXC Jaime A. Zegpi B.', at: new Date().toISOString(),
        settings: settings.all(),
        playlists: await db.getAll('playlists'),
        tracks: library.all({ includeRemoved: true }).map(t => ({ uri: t.uri, favorite: t.favorite, playCount: t.playCount, lastPlayed: t.lastPlayed, title: t.title, artist: t.artist, album: t.album, genre: t.genre, removed: t.removed, category: t.category }))
    };
    saveText(`BXC-MediaPlayer-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json', JSON.stringify(data));
}

async function importBackup() {
    try {
        const f = await pickText(['application/json', '*/*'], 50 * 1024 * 1024);
        if (!f) return;
        const j = JSON.parse(f.text);
        if (j.format !== 'bxc-backup') throw new Error('No es un respaldo de BXC-MediaPlayer');
        const ok = await modal({ title: 'Restaurar respaldo', body: `Respaldo del ${fmtDate(Date.parse(j.at))}: ${j.playlists?.length || 0} playlists, ${j.tracks?.length || 0} registros de pistas. Se combinará con la biblioteca actual.`, actions: [{ label: 'Cancelar', value: false }, { label: 'Restaurar', value: true, primary: true }] });
        if (!ok) return;
        if (j.settings) settings.import(JSON.stringify(j.settings));
        for (const p of j.playlists || []) if (p && p.id && p.name) await db.put('playlists', p);
        let n = 0;
        const ids = [];
        const patches = new Map();
        for (const r of j.tracks || []) {
            const t = library.byUri(r.uri);
            if (!t) continue;
            patches.set(t.id, { favorite: !!r.favorite, playCount: Math.max(t.playCount || 0, r.playCount || 0), lastPlayed: Math.max(t.lastPlayed || 0, r.lastPlayed || 0), removed: !!r.removed });
            ids.push(t.id); n++;
        }
        await library.updateMany(ids, t => patches.get(t.id));
        const { playlists } = await import('../playlists/playlists.js');
        await playlists.load();
        toast(`Respaldo restaurado (${n} pistas coincidentes)`);
        router.refresh();
    } catch (e) { toast('No se pudo restaurar: ' + e.message, { error: true }); }
}

export function renderIntegration(root) {
    root.append(pageHeader('Integraciones', 'Integration'),
        section('Entrada',
            settingSwitch('integration.shareReceive', 'Recibir archivos compartidos', '“Abrir con” y “Compartir” desde otras apps importan y reproducen'),
            settingSwitch('integration.deepLinks', 'Deep links bxcmedia://', 'Navegación y control: bxcmedia://player, bxcmedia://play, bxcmedia://search?q=…'),
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'Control externo: solo apps con el permiso cl.bxc.mediaplayer.permission.CONTROL (nivel “dangerous”, Android pide tu autorización al instalarlas) pueden enviar órdenes o leer el estado. Puedes revocarlo en Ajustes del sistema → Apps → (app cliente) → Permisos.')),
        section('Qué es cada cosa',
            h('dl', { class: 'kv' },
                h('dt', {}, 'Widget nativo'), h('dd', {}, '6 widgets de pantalla de inicio (Compact, Standard, Extended, Artwork, Minimal, BXC HUD). Funcionan con la app cerrada: hablan directo con el servicio de reproducción.'),
                h('dt', {}, 'Mini-player'), h('dd', {}, 'Barra de reproducción dentro de la app, visible en todas las vistas.'),
                h('dt', {}, 'Componente embebible'), h('dd', {}, 'Los visualizadores pueden empaquetarse como plugins .bxcviz y ejecutarse en un iframe aislado.'),
                h('dt', {}, 'SDK de integración'), h('dd', {}, 'Otras apps controlan la reproducción vía Media3 MediaController (sesión pública), intents con permiso CONTROL, y consultan estado vía content://cl.bxc.mediaplayer.state/now_playing.'),
                h('dt', {}, 'Control remoto'), h('dd', {}, 'Notificación multimedia, pantalla de bloqueo, Bluetooth/AVRCP, auriculares, Android Auto/relojes que usan MediaSession.'))),
        section('Widgets',
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-s)', marginTop: 0 } }, 'Mantén presionada la pantalla de inicio → Widgets → BXC-MediaPlayer.'),
            h('button', { class: 'btn btn--sm', html: icon('refresh'), on: { click: () => native.updateWidgets().then(() => toast('Widgets actualizados')) } }, 'Actualizar widgets')),
        section('SDK', h('pre', { class: 'codebox' }, SDK_SNIPPET)));
}

const SDK_SNIPPET = `// AndroidManifest.xml de la app cliente
<uses-permission android:name="cl.bxc.mediaplayer.permission.CONTROL"/>

// Control (broadcast explícito)
Intent i = new Intent("cl.bxc.mediaplayer.action.TOGGLE"); // PLAY, PAUSE, NEXT, PREVIOUS, STOP, SEEK (extra "positionMs")
i.setPackage("cl.bxc.mediaplayer");
sendBroadcast(i);

// Reproducir archivos (el usuario confirma en la app)
Intent v = new Intent(Intent.ACTION_VIEW);
v.setDataAndType(uri, "audio/*");
v.setPackage("cl.bxc.mediaplayer");
v.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
startActivity(v);

// Estado / metadatos
Cursor c = getContentResolver().query(
  Uri.parse("content://cl.bxc.mediaplayer.state/now_playing"), null, null, null, null);

// Control completo recomendado: Media3 MediaController
SessionToken t = new SessionToken(ctx,
  new ComponentName("cl.bxc.mediaplayer", "cl.bxc.mediaplayer.media.PlaybackService"));
MediaController.Builder(ctx, t).buildAsync();`;
