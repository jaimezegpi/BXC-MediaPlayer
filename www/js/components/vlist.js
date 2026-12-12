/**
 * Virtualized list: renders only visible rows (libraries with thousands of tracks
 * stay smooth and light on RAM).
 */
import { h } from '../core/dom.js';

export function vlist({ items, rowHeight = 56, render, height, className = '' }) {
    const scroller = h('div', { class: 'vlist ' + className });
    if (height) scroller.style.height = height;
    const spacer = h('div', { class: 'vlist__spacer' });
    scroller.appendChild(spacer);
    let data = items;
    let raf = 0;
    const pool = new Map();

    function draw() {
        raf = 0;
        const rh = rowHeight;
        spacer.style.height = `${data.length * rh}px`;
        const top = scroller.scrollTop, vh = scroller.clientHeight || 600;
        const first = Math.max(0, Math.floor(top / rh) - 6);
        const last = Math.min(data.length - 1, Math.ceil((top + vh) / rh) + 6);
        const keep = new Set();
        for (let i = first; i <= last; i++) {
            keep.add(i);
            let el = pool.get(i);
            if (!el) {
                el = render(data[i], i);
                el.style.top = `${i * rh}px`;
                el.style.height = `${rh}px`;
                spacer.appendChild(el);
                pool.set(i, el);
            }
        }
        for (const [i, el] of pool) if (!keep.has(i)) { el.remove(); pool.delete(i); }
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };
    scroller.addEventListener('scroll', schedule, { passive: true });
    const ro = 'ResizeObserver' in window ? new ResizeObserver(schedule) : null;
    ro?.observe(scroller);
    setTimeout(draw, 0);

    return {
        el: scroller,
        setItems(list) { data = list; for (const el of pool.values()) el.remove(); pool.clear(); draw(); },
        refresh() { for (const el of pool.values()) el.remove(); pool.clear(); draw(); },
        scrollTo(i) { scroller.scrollTop = Math.max(0, i * rowHeight - scroller.clientHeight / 3); },
        destroy() { ro?.disconnect(); cancelAnimationFrame(raf); }
    };
}
