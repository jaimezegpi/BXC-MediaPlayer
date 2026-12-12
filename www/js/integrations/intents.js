/**
 * Inter-app integration (incoming side):
 *  - "Open with" / Share (ACTION_VIEW / ACTION_SEND / SEND_MULTIPLE) → import + play
 *  - Deep links bxcmedia://<host>?q=…  (navigation + non-destructive playback control)
 */
import { bus } from '../core/bus.js';
import { settings } from '../core/settings.js';
import { router } from '../core/router.js';
import { player } from '../player/player.js';
import { ingestShared } from '../library/importer.js';
import { log } from '../core/log.js';

const ROUTES = { player: 'player', library: 'library', queue: 'queue', visualizer: 'visualizer', equalizer: 'equalizer', settings: 'settings', playlists: 'playlists', search: 'search', import: 'import', about: 'about' };
const CONTROLS = { play: () => player.play(), pause: () => player.pause(), toggle: () => player.toggle(), next: () => player.next(), previous: () => player.prev() };

export async function handleIntent(ev) {
    try {
        if (ev.action === 'play' && Array.isArray(ev.items) && ev.items.length) {
            if (!settings.get('integration.shareReceive')) return;
            const tracks = await ingestShared(ev.items);
            if (tracks.length) {
                await player.playList(tracks, 0);
                router.go('player');
                bus.emit('toast', { text: `Reproduciendo ${tracks.length} archivo(s) recibido(s)` });
            }
        } else if (ev.action === 'deeplink') {
            if (!settings.get('integration.deepLinks')) return;
            const host = String(ev.host || '').toLowerCase();
            if (CONTROLS[host]) { CONTROLS[host](); return; }
            if (ROUTES[host]) router.go(ROUTES[host], host === 'search' && ev.q ? { q: String(ev.q).slice(0, 120) } : {});
        }
    } catch (e) {
        log.error('intent: ' + e.message);
        bus.emit('toast', { text: 'No se pudo abrir el contenido recibido', error: true });
    }
}

export function initIntents() {
    bus.on('intent', handleIntent);
}
