/**
 * PLAYER — main "now playing" console (portrait, landscape, tablet/desktop, full).
 * Position bar and transport buttons live in the fixed footer: components/dock.js.
 */
import { h, icon, fmtTime, paintRange, hashId } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { router } from '../core/router.js';
import { player } from '../player/player.js';
import { viz } from '../visualizers/engine.js';
import { meters } from '../components/shell.js';
import { stateBox, sheet, toast } from '../components/ui.js';
import { trackMenu } from '../components/tracks.js';
import { library } from '../library/library.js';
import { settings } from '../core/settings.js';

/** Procedural cover (eclipse + cross, like the reference) when a file has no artwork. */
export function generatedArt(canvas, seedText) {
    const ctx = canvas.getContext('2d');
    const S = 480;
    canvas.width = S; canvas.height = S;
    let seed = parseInt(hashId(seedText || 'bxc').slice(0, 6), 36) || 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    ctx.fillStyle = '#030303'; ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    for (let i = 0; i <= S; i += 12) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, S); ctx.moveTo(0, i); ctx.lineTo(S, i); ctx.stroke(); }
    const cx = S * (0.45 + rnd() * 0.15), cy = S * (0.42 + rnd() * 0.15), r = S * (0.2 + rnd() * 0.1);
    const g = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.45, 'rgba(255,255,255,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    const cross = (x, y, w, hgt, a) => { const gg = ctx.createLinearGradient(x, y, x + w, y + hgt); gg.addColorStop(0, `rgba(255,255,255,0)`); gg.addColorStop(0.5, `rgba(255,255,255,${a})`); gg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gg; ctx.fillRect(x, y, w, hgt); };
    cross(cx - S * 0.06, 0, S * 0.12, S, 0.35);
    cross(0, cy - 6, S, 12, 0.55);
    for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.25})`; ctx.fillRect(rnd() * S, rnd() * S, 1, 1); }
}

export function render(root) {
    const t0 = player.current();
    if (!t0) {
        root.appendChild(h('div', { class: 'player__empty' }, stateBox({
            icon: 'music', title: 'Nada en reproducción',
            text: 'Importa música o videos y elige qué escuchar. La reproducción continúa en segundo plano, con la pantalla apagada y desde la notificación.',
            actions: [{ label: 'Importar multimedia', primary: true, onClick: () => router.go('import') }, { label: 'Ir a la biblioteca', onClick: () => router.go('library', { tab: 'tracks' }) }]
        })));
        const check = () => { if (player.current()) router.refresh(); };
        const offs = [bus.on('player:track', check), bus.on('player:queue', check)];
        return () => offs.forEach(f => f());
    }

    // ---------- artwork
    const isVideo = () => player.current()?.kind === 'video';
    const openArt = () => (isVideo() ? player.openVideo() : router.go('visualizer'));
    const artBtn = h('button', { class: 'art__btn', on: { click: e => { e.stopPropagation(); openArt(); } } });
    const artInner = h('div', { class: 'art__inner', on: { click: () => { if (isVideo()) player.openVideo(); } } });
    const artLabel = h('div', { class: 'art__label' });
    const art = h('div', { class: 'art brackets' }, artInner);
    artInner.append(h('div', { class: 'art__grid' }), artLabel, h('div', { class: 'art__plus' }, h('span', {}, '+'), h('span', {}, '+'), h('span', {}, '+')), h('div', { class: 'art__barcode' }),
        artBtn);
    const artwrap = h('div', { class: 'player__artwrap' },
        h('div', { class: 'player__side' }, h('span', {}, '+'), h('span', { class: 'v' }, 'BXC-MEDIA'), h('span', {}, '+')),
        art,
        h('div', { class: 'player__side' }, h('div', { class: 'ln' }), h('span', { class: 'v' }, '/// PLAYING'), h('div', { class: 'ln' })));

    // ---------- info
    const count = h('div', { class: 'player__count' });
    const title = h('h1', { class: 'player__title glitch glow' });
    const artist = h('div', { class: 'player__artist' });
    const meta = h('div', { class: 'player__meta' });
    const tech = h('div', { class: 'player__tech' });
    const favBtn = h('button', { class: 'icon-btn', 'aria-label': 'Favorito' });
    const moreBtn = h('button', { class: 'icon-btn', 'aria-label': 'Más', html: icon('more') });

    const waveCanvas = h('canvas');
    const wave = h('div', { class: 'wave brackets' }, waveCanvas);

    // ---------- volume
    const vol = h('input', { class: 'vol', type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Volumen' });
    const volPct = h('span', { class: 'volrow__pct' });
    const muteBtn = h('button', { class: 'icon-btn', 'aria-label': 'Silencio', on: { click: () => player.toggleMute() } });
    vol.addEventListener('input', () => { paintRange(vol); volPct.textContent = vol.value + '%'; player.setVolume(vol.value / 100); });
    const volrow = h('div', { class: 'volrow' }, muteBtn, vol, volPct);
    const aux = h('div', { class: 'player__aux' }, volrow,
        h('button', { class: 'btn', on: { click: () => router.go('equalizer') } }, 'EQ', h('span', { html: icon('bars') })));

    const videoChip = h('button', { class: 'chip is-active', on: { click: () => player.openVideo() }, html: icon('video') }, 'Ver video');
    const chips = h('div', { class: 'player__chips' }, videoChip,
        h('button', { class: 'chip', on: { click: () => router.go('queue') }, html: icon('queue') }, 'Cola'),
        h('button', { class: 'chip', on: { click: () => router.go('visualizer') }, html: icon('viz') }, 'Visualizer'),
        h('button', { class: 'chip', on: { click: speedMenu }, html: icon('speed') }, h('span', { id: 'speedLabel' }, '1.0×')),
        h('button', { class: 'chip', on: { click: sleepMenu }, html: icon('sleep') }, h('span', { id: 'sleepLabel' }, 'Sleep')));

    const npCard = h('button', { class: 'player__np', on: { click: () => router.go('queue') } });
    const npViz = h('canvas');

    const info = h('div', { class: 'player__info' },
        h('div', { class: 'player__head' },
            h('div', { style: { minWidth: 0 } }, count, title, artist, meta),
            tech),
        h('div', { style: { display: 'flex', gap: '6px', marginTop: '-6px' } }, favBtn, moreBtn),
        wave,
        aux, chips, npCard);

    root.appendChild(h('div', { class: 'player' }, artwrap, info));

    // ---------- live data
    const waveHandle = viz.mount(waveCanvas, { drawFn: meters.wave() });
    const npHandle = viz.mount(npViz, { drawFn: meters.bars(10) });

    function renderTrack() {
        const t = player.current();
        if (!t) return router.refresh();
        artInner.querySelectorAll('img, canvas.art__gen').forEach(n => n.remove());
        if (t.art) {
            const img = h('img', { src: t.art, alt: '' });
            img.onerror = () => { img.remove(); const c = h('canvas', { class: 'art__gen' }); generatedArt(c, t.album || t.title); artInner.prepend(c); };
            artInner.prepend(img);
        } else {
            const c = h('canvas', { class: 'art__gen' });
            generatedArt(c, t.album || t.title || t.name);
            artInner.prepend(c);
        }
        artLabel.innerHTML = '';
        artLabel.append((t.album || t.title || '').toUpperCase(), ' ™', h('small', {}, String(t.year || '')));
        title.textContent = t.title || t.name;
        title.dataset.text = t.title || t.name;
        requestAnimationFrame(fitTitle);
        artist.textContent = t.artist || 'Artista desconocido';
        meta.innerHTML = '';
        const bits = [t.year || null, fmtTime(t.durationMs || player.state.duration), t.genre || (t.kind === 'video' ? 'Video' : null)].filter(Boolean);
        bits.forEach((b, i) => { if (i) meta.appendChild(h('span', { class: 'sep' }, '•')); meta.appendChild(h('span', {}, String(b))); });
        favBtn.innerHTML = icon(t.favorite ? 'heartFill' : 'heart');
        favBtn.onclick = () => library.toggleFavorite(t.id).then(() => { favBtn.innerHTML = icon(library.get(t.id)?.favorite ? 'heartFill' : 'heart'); });
        moreBtn.onclick = () => trackMenu(t, { list: null });
        videoChip.hidden = t.kind !== 'video';
        artBtn.innerHTML = icon(t.kind === 'video' ? 'play' : 'expand');
        artBtn.setAttribute('aria-label', t.kind === 'video' ? 'Ver video' : 'Visualizador a pantalla completa');
        artBtn.classList.toggle('art__btn--video', t.kind === 'video');
        renderTech();
        // now playing card (mobile)
        npCard.innerHTML = '';
        const next = player.queue[player.state.index + 1];
        npCard.append(t.art ? h('img', { src: t.art, alt: '' }) : h('div', { style: { width: '76px', height: '64px', display: 'grid', placeItems: 'center' }, html: icon('note') }),
            h('div', { style: { minWidth: 0 } }, h('div', { class: 'ellipsis' }, next ? 'Next: ' + (next.title || next.name) : t.title), h('div', { class: 'dim ellipsis', style: { fontSize: 'var(--fs-xs)', marginTop: '4px' } }, next ? next.artist : t.artist)),
            npViz, h('span', { html: icon('chevron'), style: { width: '18px' } }));
    }

    /** Shrinks the title until its longest word fits the column (never breaks words). */
    function fitTitle() {
        if (!title.isConnected) return;
        title.style.fontSize = '';
        let size = parseFloat(getComputedStyle(title).fontSize) || 40;
        let guard = 30;
        while (guard-- > 0 && size > 20 && (title.scrollWidth > title.clientWidth + Math.max(4, size * 0.2) || title.offsetHeight > size * 1.15 * 3.2)) {
            size -= 2;
            title.style.fontSize = size + 'px';
        }
        if (title.scrollWidth > title.clientWidth + Math.max(4, size * 0.2)) title.style.overflowWrap = 'anywhere'; else title.style.overflowWrap = '';
    }
    window.addEventListener('resize', fitTitle);

    function renderTech() {
        const t = player.current() || {};
        const f = player.state.format || {};
        const br = f.bitrate > 0 ? f.bitrate : t.bitrate;
        const sr = f.sampleRate > 0 ? f.sampleRate : t.sampleRate;
        const fmt = (t.ext || (f.mime || '').split('/')[1] || '—').toUpperCase();
        tech.innerHTML = '';
        const cell = (k, v) => h('div', {}, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
        tech.append(cell('Bitrate', br ? Math.round(br / 1000) + ' kbps' : '—'), cell('Samplerate', sr ? (sr / 1000).toFixed(1) + ' kHz' : '—'), cell('Format', fmt));
        count.textContent = `TRACK ${String(player.state.index + 1).padStart(2, '0')} / ${String(player.state.count || player.queue.length).padStart(2, '0')}`;
    }

    function renderState() {
        const s = player.state;
        if (document.activeElement !== vol) { vol.value = Math.round((s.volume ?? 1) * 100); paintRange(vol); volPct.textContent = vol.value + '%'; }
        muteBtn.innerHTML = icon(s.volume > 0 ? 'volume' : 'mute');
        document.getElementById('speedLabel').textContent = (s.speed || 1).toFixed(2).replace(/0$/, '') + '×';
        const sl = document.getElementById('sleepLabel');
        sl.textContent = s.sleepEndOfTrack ? 'Fin pista' : s.sleepAt ? fmtTime(s.sleepAt - Date.now()) : 'Sleep';
        renderTech();
    }

    renderTrack();
    renderState();
    const offs = [bus.on('player:track', renderTrack), bus.on('player:state', renderState), bus.on('player:queue', renderTrack)];

    // swipe on artwork: left/right = next/prev
    let sx = 0;
    art.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    art.addEventListener('touchend', e => {
        const dx = e.changedTouches[0].clientX - sx;
        if (Math.abs(dx) > 60) dx < 0 ? player.next() : player.prev();
    });

    return () => { offs.forEach(f => f()); waveHandle.destroy(); npHandle.destroy(); window.removeEventListener('resize', fitTitle); };
}

function speedMenu() {
    sheet({
        title: 'Velocidad de reproducción',
        items: [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map(s => ({
            icon: Math.abs((player.state.speed || 1) - s) < 0.01 ? 'check' : 'speed', label: s.toFixed(2) + '×', onClick: () => player.setSpeed(s)
        }))
    });
}

function sleepMenu() {
    const opts = [[0, 'Desactivar'], [5, '5 minutos'], [15, '15 minutos'], [30, '30 minutos'], [45, '45 minutos'], [60, '1 hora'], [90, '1 h 30 min']];
    sheet({
        title: 'Temporizador de apagado', sub: 'Pausa con fade-out al cumplirse el tiempo',
        items: [
            ...opts.map(([m, l]) => ({ icon: m ? 'timer' : 'close', label: l, onClick: () => { player.sleep(m * 60000); toast(m ? `Se detendrá en ${l}` : 'Temporizador desactivado'); } })),
            { icon: 'sleep', label: 'Al terminar la pista actual', onClick: () => { player.sleep(0, true); toast('Se detendrá al terminar la pista'); } }
        ]
    });
}

export const def = { render, title: 'Player' };
export { settings };
