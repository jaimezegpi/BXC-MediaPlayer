/**
 * Drag-to-reorder list (pointer events, works with touch and mouse).
 * renderRow(item, index) must return an element containing a [data-handle] node.
 */
import { h } from '../core/dom.js';

export function sortableList({ items, renderRow, onMove, rowHeight = 56, limit = 1500 }) {
    const el = h('div', { class: 'list-static', style: { position: 'relative' } });
    let data = items;

    function draw() {
        el.innerHTML = '';
        data.slice(0, limit).forEach((it, i) => {
            const row = renderRow(it, i);
            row.classList.add('is-static');
            row.style.height = rowHeight + 'px';
            const handle = row.querySelector('[data-handle]');
            if (handle) attach(row, handle, i);
            el.appendChild(row);
        });
    }

    function attach(row, handle, index) {
        handle.style.touchAction = 'none';
        handle.addEventListener('pointerdown', e => {
            e.preventDefault();
            e.stopPropagation();
            handle.setPointerCapture(e.pointerId);
            const startY = e.clientY;
            let target = index;
            row.classList.add('is-dragging');
            const rows = Array.from(el.children);
            const move = ev => {
                const dy = ev.clientY - startY;
                row.style.transform = `translateY(${dy}px)`;
                target = Math.max(0, Math.min(rows.length - 1, index + Math.round(dy / rowHeight)));
                rows.forEach((r, k) => {
                    if (r === row) return;
                    let shift = 0;
                    if (index < target && k > index && k <= target) shift = -rowHeight;
                    if (index > target && k < index && k >= target) shift = rowHeight;
                    r.style.transform = shift ? `translateY(${shift}px)` : '';
                    r.style.transition = 'transform .12s';
                });
            };
            const up = () => {
                handle.removeEventListener('pointermove', move);
                handle.removeEventListener('pointerup', up);
                handle.removeEventListener('pointercancel', up);
                rows.forEach(r => { r.style.transform = ''; r.style.transition = ''; });
                row.classList.remove('is-dragging');
                if (target !== index) {
                    const [m] = data.splice(index, 1);
                    data.splice(target, 0, m);
                    draw();
                    onMove(index, target);
                }
            };
            handle.addEventListener('pointermove', move);
            handle.addEventListener('pointerup', up);
            handle.addEventListener('pointercancel', up);
        });
    }

    draw();
    return { el, setItems(next) { data = next; draw(); } };
}
