/**
 * Transport dock: position bar + shuffle / previous / play / next / repeat.
 * There is a single instance for the whole app and it lives outside the
 * scrolling area, so the controls never leave the screen:
 *  - phone  : above the bottom navigation, on the player and visualizer views
 *             (every other view shows the mini-player, which has its own controls)
 *  - tablet / desktop : inside the footer info bar, on every view
 */
import { h, icon, fmtTime } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { player } from '../player/player.js';

/** Same condition as the tablet / desktop layout in shell.css. */
const WIDE = '(min-width: 900px) and (min-height: 521px)';

export function buildDock(phoneSlot, wideSlot, wideBefore) {
    // ---------- seek bar
    const curT = h('span'), durT = h('span');
    const fill = h('div', { class: 'seek__fill' }), buf = h('div', { class: 'seek__buf' }), thumb = h('div', { class: 'seek__thumb' });
    const seek = h('div', { class: 'seek', role: 'slider', 'aria-label': 'Posición', tabindex: 0 }, h('div', { class: 'seek__track' }), buf, fill, thumb);
    let dragging = false, dragPos = 0;

    const paint = pos => {
        const pct = Math.max(0, Math.min(100, pos / (player.state.duration || 1) * 100));
        fill.style.width = pct + '%';
        thumb.style.left = pct + '%';
        curT.textContent = fmtTime(pos);
    };
    const posFromEvent = e => {
        const r = seek.getBoundingClientRect();
        return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * player.state.duration;
    };
    const drag = e => { dragPos = posFromEvent(e); paint(dragPos); };
    const drop = () => { if (!dragging) return; dragging = false; seek.classList.remove('is-drag'); player.seek(dragPos); };
    seek.addEventListener('pointerdown', e => { dragging = true; seek.classList.add('is-drag'); seek.setPointerCapture(e.pointerId); drag(e); });
    seek.addEventListener('pointermove', e => { if (dragging) drag(e); });
    seek.addEventListener('pointerup', drop);
    seek.addEventListener('pointercancel', drop);
    seek.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight') player.seek(player.position() + 5000);
        if (e.key === 'ArrowLeft') player.seek(Math.max(0, player.position() - 5000));
    });

    // ---------- buttons
    const tb = (ic, label, fn, cls = '') => h('button', { class: 'tbtn ' + cls, 'aria-label': label, html: icon(ic), on: { click: fn } });
    const shuffleBtn = tb('shuffle', 'Aleatorio', () => player.toggleShuffle());
    const playBtn = tb('play', 'Reproducir / pausa', () => player.toggle(), 'tbtn--main brackets');
    const repeatBtn = tb('repeat', 'Repetir', () => player.cycleRepeat());

    const dock = h('div', { class: 'dock', role: 'group', 'aria-label': 'Controles de reproducción' },
        h('div', { class: 'seekrow' }, curT, seek, durT),
        h('div', { class: 'transport' }, shuffleBtn,
            tb('prev', 'Anterior', () => player.prev(), 'tbtn--split'), playBtn,
            tb('next', 'Siguiente', () => player.next(), 'tbtn--split'), repeatBtn));

    const render = () => {
        const s = player.state;
        dock.hidden = !player.current();
        playBtn.innerHTML = icon(s.playing ? 'pause' : 'play');
        shuffleBtn.classList.toggle('is-on', !!s.shuffle);
        repeatBtn.classList.toggle('is-on', s.repeat > 0);
        repeatBtn.innerHTML = icon(s.repeat === 1 ? 'repeatOne' : 'repeat');
        durT.textContent = fmtTime(s.duration);
        buf.style.width = s.duration ? Math.min(100, (s.buffered || 0) / s.duration * 100) + '%' : '0';
        if (!dragging) paint(player.position());
    };
    ['player:state', 'player:track', 'player:queue'].forEach(ev => bus.on(ev, render));
    setInterval(() => { if (!document.hidden && !dragging && player.state.playing && dock.offsetParent) paint(player.position()); }, 250);

    // ---------- placement
    const mq = window.matchMedia(WIDE);
    const place = () => { if (mq.matches) wideSlot.insertBefore(dock, wideBefore); else phoneSlot.appendChild(dock); };
    mq.addEventListener('change', place);
    place();
    render();
}
