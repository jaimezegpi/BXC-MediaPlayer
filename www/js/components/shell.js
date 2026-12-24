/**
 * App shell: top bar, sidebar (library + queue + now playing), bottom nav,
 * mini-player, desktop info bar and hint bar. All views live inside #main.
 */
import { h, icon, $, fmtTime } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { router } from '../core/router.js';
import { player } from '../player/player.js';
import { library } from '../library/library.js';
import { playlists } from '../playlists/playlists.js';
import { viz } from '../visualizers/engine.js';
import { artEl } from './tracks.js';
import { buildDock } from './dock.js';

/** Small real-signal meters used across the chrome. */
export const meters = {
    bars(n = 24) {
        return (ctx, f, e) => {
            ctx.clearRect(0, 0, e.w, e.h);
            ctx.fillStyle = e.color;
            const bw = e.w / n;
            for (let i = 0; i < n; i++) {
                const v = Math.max(0.06, f.bands[Math.floor(i / n * 56)]);
                const hh = v * e.h;
                ctx.globalAlpha = 0.35 + v * 0.65;
                ctx.fillRect(i * bw + bw * 0.25, (e.h - hh) / 2, Math.max(1, bw * 0.5), hh);
            }
            ctx.globalAlpha = 1;
        };
    },
    /** Rolling waveform (oscilloscope history) as in the reference "waveform" strip. */
    wave() {
        const hist = [];
        return (ctx, f, e) => {
            const cols = Math.max(40, Math.floor(e.w / (4 * e.dpr)));
            let peak = 0;
            for (let i = 0; i < f.wave.length; i++) peak = Math.max(peak, Math.abs(f.wave[i]));
            hist.push(Math.max(f.rms * 2.2, peak * 0.9));
            while (hist.length > cols) hist.shift();
            ctx.clearRect(0, 0, e.w, e.h);
            const step = e.w / cols;
            ctx.fillStyle = e.color;
            for (let i = 0; i < hist.length; i++) {
                const v = Math.min(1, hist[i]);
                const hh = Math.max(e.dpr, v * e.h * 0.92);
                const x = e.w - (hist.length - i) * step;
                ctx.globalAlpha = 0.25 + 0.75 * (i / hist.length);
                for (let y = 0; y < hh; y += 3 * e.dpr) {
                    ctx.fillRect(x, e.h / 2 - hh / 2 + y, Math.max(1, step * 0.45), 1.6 * e.dpr);
                }
                if (v > 0.75) { ctx.globalAlpha = 1; ctx.fillRect(x, e.h / 2 - hh / 2, Math.max(1, step * 0.45), hh); }
            }
            ctx.globalAlpha = 1;
        };
    }
};

const NAV = [
    { id: 'tracks', icon: 'list', label: 'All Tracks', route: ['library', { tab: 'tracks' }], count: s => s.tracks },
    { id: 'favorites', icon: 'heart', label: 'Favorites', route: ['library', { tab: 'favorites' }], count: s => s.favorites },
    { id: 'playlists', icon: 'layers', label: 'Playlists', route: ['playlists', {}], count: () => playlists.all().length },
    { id: 'albums', icon: 'disc', label: 'Albums', route: ['library', { tab: 'albums' }], count: s => s.albums },
    { id: 'artists', icon: 'user', label: 'Artists', route: ['library', { tab: 'artists' }], count: s => s.artists },
    { id: 'genres', icon: 'dots', label: 'Genres', route: ['library', { tab: 'genres' }], count: s => s.genres },
    { id: 'videos', icon: 'video', label: 'Videos', route: ['library', { tab: 'videos' }], count: s => s.videos },
    { id: 'podcasts', icon: 'mic', label: 'Podcasts', route: ['library', { tab: 'podcasts' }], count: s => s.podcasts },
    { id: 'audiobooks', icon: 'book', label: 'Audiobooks', route: ['library', { tab: 'audiobooks' }], count: s => s.audiobooks },
    { id: 'folders', icon: 'folder', label: 'Folders', route: ['library', { tab: 'folders' }], count: s => s.folders }
];

const BOTTOM = [
    { id: 'player', icon: 'music', label: 'Music', route: ['player', {}] },
    { id: 'videos', icon: 'video', label: 'Videos', route: ['library', { tab: 'videos' }] },
    { id: 'library', icon: 'folder', label: 'Library', route: ['library', { tab: 'tracks' }] },
    { id: 'favorites', icon: 'star', label: 'Favorites', route: ['library', { tab: 'favorites' }] },
    { id: 'more', icon: 'more', label: 'More', route: ['more', {}] }
];

let sidebarEl, scrim;

export function openSidebar(open = true) {
    sidebarEl.classList.toggle('is-open', open);
    if (open && !scrim && getComputedStyle(sidebarEl).position === 'fixed') {
        scrim = h('div', { class: 'sidebar-scrim', on: { click: () => openSidebar(false) } });
        document.body.appendChild(scrim);
    } else if (!open && scrim) { scrim.remove(); scrim = null; }
}
export const sidebarOpen = () => sidebarEl.classList.contains('is-open') && getComputedStyle(sidebarEl).position === 'fixed';

export function buildShell() {
    const app = $('#app');
    sidebarEl = $('#sidebar');

    // ---------- top bar
    const clockD = h('span'), clockT = h('span');
    const tick = () => {
        const d = new Date();
        clockD.textContent = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: '2-digit' }).toUpperCase();
        clockT.textContent = d.toLocaleTimeString('es-CL', { hour12: false });
    };
    tick();
    setInterval(() => { if (!document.hidden) tick(); }, 1000);
    const topWave = h('canvas', { class: 'topbar__wave' });
    const npState = h('span', {}, 'PLAYING NOW');
    $('#topbar').append(
        h('button', { class: 'icon-btn topbar__btn-menu', 'aria-label': 'Menú', html: icon('grid'), on: { click: () => openSidebar(!sidebarEl.classList.contains('is-open')) } }),
        h('button', { class: 'topbar__brand', on: { click: () => router.go('home') } }, h('span', { class: 'br' }, '['), h('b', { class: 'glow' }, 'BXC-MediaPlayer'), h('span', { class: 'br' }, ']')),
        h('div', { class: 'topbar__line' }),
        h('button', { class: 'topbar__np', on: { click: () => router.go('player') } }, h('span', { class: 'br' }, '['), h('span', { html: icon('play') , style: { width: '14px' } }), npState, h('span', { html: icon('back'), style: { width: '14px' } }), h('span', { class: 'br' }, ']')),
        h('div', { class: 'topbar__line' }),
        topWave,
        h('button', { class: 'icon-btn topbar__btn-eq', 'aria-label': 'Visualizador', on: { click: () => router.go('visualizer') }, html: icon('bars') }),
        h('div', { class: 'topbar__sep topbar__btn-settings' }),
        h('button', { class: 'icon-btn topbar__btn-settings', 'aria-label': 'Configuración', html: icon('settings'), on: { click: () => router.go('settings') } }),
        h('div', { class: 'topbar__clock' }, clockD, clockT)
    );
    viz.mount(topWave, { drawFn: meters.bars(40) });

    // ---------- sidebar
    const navList = h('ul', { class: 'navlist' });
    const queueBox = h('div', { class: 'side-queue' });
    const npBox = h('div');
    const libCount = h('span', { class: 'count' });
    const qCount = h('span', { class: 'count' });
    sidebarEl.append(
        h('div', { class: 'side-sec' },
            h('button', { class: 'side-sec__h', on: { click: () => { router.go('library', { tab: 'tracks' }); openSidebar(false); } } }, 'Library', libCount),
            navList),
        h('div', { class: 'side-sep' }),
        h('div', { class: 'side-sec' },
            h('button', { class: 'side-sec__h', on: { click: () => { router.go('queue'); openSidebar(false); } } }, 'Queue', qCount),
            queueBox),
        h('div', { class: 'side-sep' }),
        h('div', { class: 'side-sec' },
            h('button', { class: 'side-sec__h', on: { click: () => { router.go('player'); openSidebar(false); } } }, 'Now Playing'),
            npBox),
        h('div', { class: 'side-sep' }),
        h('ul', { class: 'navlist' },
            [['home', 'Dashboard', 'home'], ['import', 'Importar', 'import'], ['search', 'Buscar', 'search'], ['visualizer', 'Visualizer', 'viz'], ['equalizer', 'Equalizer', 'eq'], ['settings', 'Settings', 'settings'], ['about', 'Acerca de', 'info']].map(([r, label, ic]) =>
                h('li', {}, h('button', { class: 'navlist__item', dataset: { route: r }, on: { click: () => { router.go(r); openSidebar(false); } } }, h('span', { html: icon(ic) }), label, h('span'))))),
        h('div', { class: 'side-credit' }, 'Creado por BXC Jaime A. Zegpi B.')
    );

    function renderNav() {
        const s = library.stats();
        libCount.textContent = s.tracks + s.videos;
        navList.innerHTML = '';
        const cur = router.current;
        for (const n of NAV) {
            const active = cur && cur.name === n.route[0] && (n.route[1].tab ? cur.params.tab === n.route[1].tab : true);
            navList.appendChild(h('li', {}, h('button', {
                class: 'navlist__item' + (active ? ' is-active' : ''),
                on: { click: () => { router.go(...n.route); openSidebar(false); } }
            }, h('span', { html: icon(n.icon) }), n.label, h('span', { class: 'count' }, String(n.count(s))))));
        }
        sidebarEl.querySelectorAll('[data-route]').forEach(b => b.classList.toggle('is-active', cur && cur.name === b.dataset.route));
    }

    function renderQueue() {
        const q = player.queue;
        qCount.textContent = q.length;
        queueBox.innerHTML = '';
        const start = Math.max(0, player.state.index);
        q.slice(start, start + 5).forEach((it, k) => {
            const i = start + k;
            queueBox.appendChild(h('button', { class: 'qrow' + (i === player.state.index ? ' is-current' : ''), on: { click: () => player.skipTo(i) } },
                h('span', {}, String(i + 1).padStart(2, '0')), h('span', { class: 'ellipsis' }, it.title || it.name)));
        });
        if (!q.length) queueBox.appendChild(h('div', { class: 'dim', style: { fontSize: 'var(--fs-xs)', padding: '6px 0' } }, 'Cola vacía'));
    }

    function renderNp() {
        const t = player.current();
        npBox.innerHTML = '';
        if (!t) { npBox.appendChild(h('div', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'Nada en reproducción')); return; }
        npBox.appendChild(h('button', { class: 'side-np', on: { click: () => router.go('player') } },
            artEl(t, ''), h('div', { style: { textAlign: 'left', minWidth: 0 } }, h('div', { class: 't ellipsis' }, t.title), h('div', { class: 's ellipsis' }, t.artist), h('div', { class: 's' }, t.year || ''))));
    }

    // ---------- bottom nav
    const bnav = $('#bottomnav');
    const renderBottom = () => {
        bnav.innerHTML = '';
        const cur = router.current;
        for (const b of BOTTOM) {
            const active = cur && cur.name === b.route[0] && (!b.route[1].tab || cur.params.tab === b.route[1].tab);
            bnav.appendChild(h('button', { class: 'bottomnav__item' + (active ? ' is-active' : ''), on: { click: () => router.go(...b.route) } }, h('span', { html: icon(b.icon) }), b.label));
        }
    };

    // ---------- mini player
    const mini = $('#miniplayer');
    const miniViz = h('canvas', { class: 'mini__viz' });
    const miniProg = h('div', { class: 'mini__prog' });
    const miniArt = h('div');
    const miniTitle = h('div', { class: 'mini__title' });
    const miniSub = h('div', { class: 'mini__sub' });
    const miniPlay = h('button', { class: 'icon-btn', 'aria-label': 'Reproducir/Pausa', on: { click: e => { e.stopPropagation(); player.toggle(); } } });
    const miniBtn = (ic, label, fn) => h('button', { class: 'icon-btn', 'aria-label': label, html: icon(ic), on: { click: e => { e.stopPropagation(); fn(); } } });
    const miniCtl = h('div', { class: 'mini__ctl' }, miniBtn('prev', 'Anterior', () => player.prev()), miniPlay, miniBtn('next', 'Siguiente', () => player.next()));
    const miniEl = h('div', { class: 'mini', role: 'button', on: { click: () => router.go('player') } },
        miniArt, h('div', { class: 'mini__info' }, miniTitle, miniSub), miniViz, miniCtl, miniProg);
    mini.appendChild(miniEl);
    viz.mount(miniViz, { drawFn: meters.bars(8) });

    function renderMini() {
        const t = player.current();
        mini.hidden = !t;
        if (!t) return;
        miniArt.replaceChildren(artEl(t, 'mini__art'));
        miniTitle.textContent = t.title || t.name;
        miniSub.textContent = t.artist || '';
        miniPlay.innerHTML = icon(player.state.playing ? 'pause' : 'play');
    }

    // ---------- info bar (desktop)
    const info = $('#infobar');
    const ivTitle = h('div', { class: 'v' }), ivArtist = h('div', { class: 'k' }), ivAlbum = h('div', { class: 'v' }), ivMood = h('div', { class: 'v' });
    const infoViz = h('canvas');
    const infoDeco = h('div', { class: 'infobar__deco' }, infoViz, h('span', { html: icon('dots'), style: { width: '36px', height: '36px' } }));
    info.append(
        h('div', { class: 'infobar__cell' }, h('span', { html: icon('globe') }), h('div', {}, h('div', { class: 'v' }, 'BXC-MediaPlayer'), h('div', { class: 'k', id: 'appver' }, 'v1.1.1'))),
        h('div', { class: 'infobar__cell infobar__cell--track' }, ivTitle, ivArtist),
        h('div', { class: 'infobar__cell infobar__cell--x' }, h('div', { class: 'k' }, 'Album'), ivAlbum),
        h('div', { class: 'infobar__cell infobar__cell--x' }, h('div', { class: 'k' }, 'Genre'), ivMood),
        infoDeco
    );
    buildDock(mini, info, infoDeco);
    viz.mount(infoViz, { drawFn: meters.bars(22) });
    const renderInfo = () => {
        const t = player.current();
        ivTitle.textContent = t ? (t.title || t.name) : '—';
        ivArtist.textContent = t?.artist || '';
        ivAlbum.textContent = t?.album || '—';
        ivMood.textContent = t?.genre || '—';
        npState.textContent = player.state.playing ? 'PLAYING NOW' : (t ? 'PAUSED' : 'STANDBY');
    };

    // ---------- hint bar (desktop)
    const hint = $('#hintbar');
    const renderHint = () => {
        hint.innerHTML = '';
        const cur = router.current?.name;
        const link = (r, label) => h('button', { class: cur === r ? 'is-active' : '', on: { click: () => router.go(r) } }, label);
        hint.append(h('span', {}, '>'), link('player', 'Music'), h('span', { class: 'dot' }, '•'), link('visualizer', 'Visualizer'), h('span', { class: 'dot' }, '•'),
            link('equalizer', 'Equalizer'), h('span', { class: 'dot' }, '•'), link('settings', 'Settings'),
            h('span', { class: 'grow' }), h('span', {}, 'ESC Back'), h('span', { class: 'dot' }, '|'), h('span', {}, 'Enter Select'), h('span', { class: 'sq' }));
    };

    const all = () => { renderNav(); renderQueue(); renderNp(); renderBottom(); renderMini(); renderInfo(); renderHint(); };
    bus.on('route', r => { renderNav(); renderBottom(); renderHint(); app.classList.toggle('is-player', r.name === 'player' || r.name === 'visualizer'); });
    bus.on('library:changed', renderNav);
    bus.on('playlists:changed', renderNav);
    bus.on('player:queue', () => { renderQueue(); renderNp(); renderMini(); renderInfo(); });
    bus.on('player:track', () => { renderQueue(); renderNp(); renderMini(); renderInfo(); });
    let lastPlaying = null;
    bus.on('player:state', s => {
        const d = player.state.duration;
        miniProg.style.width = d ? `${(player.position() / d) * 100}%` : '0';
        if (s.playing !== lastPlaying) { lastPlaying = s.playing; renderMini(); renderInfo(); }
    });
    all();
}

export { fmtTime };
