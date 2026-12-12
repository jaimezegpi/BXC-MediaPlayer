/** DASHBOARD — overview, quick actions, recent and suggested content. */
import { h, icon, fmtDuration, fmtBytes } from '../core/dom.js';
import { router } from '../core/router.js';
import { library } from '../library/library.js';
import { player } from '../player/player.js';
import { playlists, AUTO } from '../playlists/playlists.js';
import { bus } from '../core/bus.js';
import { artEl } from '../components/tracks.js';
import { stateBox } from '../components/ui.js';
import { viz } from '../visualizers/engine.js';
import { meters } from '../components/shell.js';

export function render(root) {
    const draw = () => {
        root.innerHTML = '';
        const s = library.stats();
        const cur = player.current();
        const heroViz = h('canvas', { style: { width: '100%', height: '70px' } });
        root.appendChild(h('div', { class: 'dash' },
            h('div', { class: 'dash__hero brackets' },
                h('div', { class: 'label' }, '// SYSTEM STATUS'),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' } },
                    h('div', { style: { flex: 1, minWidth: '200px' } },
                        h('div', { style: { fontSize: 'var(--fs-xl)' }, class: 'glow' }, cur ? cur.title : 'BXC-MediaPlayer'),
                        h('div', { class: 'muted', style: { marginTop: '6px' } }, cur ? `${cur.artist || ''} ${player.state.playing ? '· PLAYING' : '· PAUSED'}` : 'Consola multimedia lista.')),
                    cur ? h('button', { class: 'btn btn--primary', html: icon(player.state.playing ? 'pause' : 'play'), on: { click: () => player.toggle() } }, player.state.playing ? 'Pausa' : 'Reproducir') : null,
                    cur ? h('button', { class: 'btn', on: { click: () => router.go('player') } }, 'Abrir player') : h('button', { class: 'btn btn--primary', on: { click: () => router.go('import') } }, 'Importar multimedia')),
                heroViz),
            h('div', { class: 'dash__stats' },
                stat('Pistas', s.tracks, () => router.go('library', { tab: 'tracks' })),
                stat('Videos', s.videos, () => router.go('library', { tab: 'videos' })),
                stat('Álbumes', s.albums, () => router.go('library', { tab: 'albums' })),
                stat('Artistas', s.artists, () => router.go('library', { tab: 'artists' })),
                stat('Playlists', playlists.all().length, () => router.go('playlists')),
                stat('Duración', fmtDuration(s.durationMs)),
                stat('Tamaño', fmtBytes(s.bytes)),
                s.missing ? stat('Inaccesibles', s.missing, () => router.go('sources')) : null),
            h('div', { class: 'sec-h' }, 'Accesos rápidos', h('span', { class: 'sec-h__line' })),
            h('div', { class: 'quick' },
                q('import', 'Importar', () => router.go('import')),
                q('search', 'Buscar', () => router.go('search')),
                q('shuffle', 'Mezclar todo', () => player.playList(library.songs(), 0, { shuffle: true })),
                q('heart', 'Favoritos', () => router.go('library', { tab: 'favorites' })),
                q('viz', 'Visualizador', () => router.go('visualizer')),
                q('eq', 'Ecualizador', () => router.go('equalizer')),
                q('palette', 'Apariencia', () => router.go('appearance')),
                q('clock', 'Historial', () => router.go('library', { tab: 'history' }))),
            shelf('Reproducido recientemente', library.recentlyPlayed(20), 'recent'),
            shelf('Agregado recientemente', library.recentlyAdded(20), 'added'),
            h('div', { class: 'sec-h' }, 'Playlists automáticas', h('span', { class: 'sec-h__line' })),
            h('div', { class: 'quick' }, AUTO.map(a => {
                const n = playlists.tracksOf(a).length;
                return h('button', { class: 'btn', html: icon(a.icon), on: { click: () => router.go('playlist', { id: a.id }) } }, `${a.name} · ${n}`);
            })),
            !library.size ? stateBox({ icon: 'import', title: 'Comienza aquí', text: 'Importa archivos individuales, carpetas completas o todo el almacenamiento del dispositivo.', actions: [{ label: 'Importar', primary: true, onClick: () => router.go('import') }] }) : null
        ));
        handle?.destroy();
        handle = viz.mount(heroViz, { drawFn: meters.wave() });
    };
    let handle = null;
    draw();
    const offs = [bus.on('library:changed', draw), bus.on('player:track', draw)];
    return () => { offs.forEach(f => f()); handle?.destroy(); };
}

function stat(k, v, onClick) {
    return h(onClick ? 'button' : 'div', { class: 'stat', style: { textAlign: 'left' }, on: onClick ? { click: onClick } : null }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, String(v)));
}
function q(ic, label, fn) { return h('button', { class: 'btn', html: icon(ic), on: { click: fn } }, label); }
function shelf(title, list, tab) {
    if (!list.length) return null;
    return h('div', {},
        h('div', { class: 'sec-h' }, title, h('span', { class: 'sec-h__line' }), h('button', { class: 'sec-h__count', on: { click: () => router.go('library', { tab }) } }, 'VER TODO ▸')),
        h('div', { class: 'hscroll' }, list.map((t, i) => h('button', { class: 'card', on: { click: () => player.playList(list, i) } },
            h('div', { class: 'card__art' }, artEl(t, '')), h('div', { class: 'card__title' }, t.title), h('div', { class: 'card__sub' }, t.artist || '—')))));
}
