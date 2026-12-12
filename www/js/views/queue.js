/**
 * QUEUE — current playback queue: drag to reorder, remove, jump, clear, save as playlist.
 * HISTORY — recently played list.
 */
import { h, icon, fmtTime, fmtDate } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { router } from '../core/router.js';
import { player } from '../player/player.js';
import { library } from '../library/library.js';
import { playlists } from '../playlists/playlists.js';
import { pageHeader, stateBox, prompt, toast, confirmDialog } from '../components/ui.js';
import { sortableList } from '../components/sortable.js';
import { trackList } from '../components/tracks.js';

export function render(root) {
    let list = null;
    const head = h('div');
    const body = h('div');
    root.append(head, body);

    const row = (it, i) => {
        const cur = i === player.state.index;
        return h('div', { class: 'row' + (cur ? ' is-current' : '') },
            h('div', { class: 'row__num qrow-drag', 'data-handle': '', 'aria-label': 'Arrastrar', html: icon('drag') }),
            h('button', { class: 'row__main', style: { textAlign: 'left' }, on: { click: () => player.skipTo(i) } },
                h('div', { class: 'row__title' }, (cur ? '▶ ' : '') + (it.title || it.name)),
                h('div', { class: 'row__sub' }, [it.artist, it.album].filter(Boolean).join(' · ') || (it.kind === 'video' ? 'Video' : '—'))),
            h('div', { class: 'row__meta' }, fmtTime(library.get(it.id)?.durationMs || 0)),
            h('button', { class: 'row__more', 'aria-label': 'Quitar de la cola', html: icon('close'), on: { click: () => player.removeAt(i) } }));
    };

    const draw = () => {
        const q = player.queue;
        head.innerHTML = '';
        head.append(pageHeader('Cola', `Queue · ${q.length} elementos`, [
            h('button', { class: 'btn btn--sm', html: icon('layers'), disabled: !q.length, on: { click: async () => {
                const name = await prompt('Guardar cola como playlist', { value: 'Cola ' + new Date().toLocaleDateString() });
                if (!name) return;
                const p = await playlists.create(name, { trackIds: q.map(i => i.id).filter(id => library.get(id)) });
                toast('Playlist creada'); router.go('playlist', { id: p.id });
            } } }, 'Guardar'),
            h('button', { class: 'btn btn--sm', html: icon('trash'), disabled: !q.length, on: { click: async () => { if (await confirmDialog('Vaciar cola', 'Se detendrá la reproducción.', { ok: 'Vaciar', danger: true })) player.clearQueue(); } } }, 'Vaciar'),
            h('button', { class: 'btn btn--sm', html: icon('clock'), on: { click: () => router.go('history') } }, 'Historial')
        ]));
        if (!q.length) {
            body.replaceChildren(stateBox({ icon: 'queue', title: 'Cola vacía', text: 'Reproduce una canción, álbum o playlist para llenar la cola.', actions: [{ label: 'Ir a la biblioteca', primary: true, onClick: () => router.go('library', { tab: 'tracks' }) }] }));
            list = null;
            return;
        }
        list = sortableList({ items: q.slice(), renderRow: row, onMove: (from, to) => player.move(from, to) });
        body.replaceChildren(h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)', margin: '0 0 8px' } }, 'Arrastra ⋮⋮ para reordenar · toca para saltar'), list.el);
    };
    draw();
    let lastIndex = player.state.index;
    const offs = [
        bus.on('player:queue', draw),
        bus.on('player:state', s => { if (s.index !== lastIndex) { lastIndex = s.index; draw(); } })
    ];
    return () => offs.forEach(f => f());
}

export function renderHistory(root) {
    let tl = null;
    const draw = () => {
        tl?.destroy();
        root.innerHTML = '';
        const rows = library.history();
        root.append(pageHeader('Historial', 'Recently played', rows.length ? [
            h('button', { class: 'btn btn--sm', html: icon('trash'), on: { click: async () => { if (await confirmDialog('Borrar historial', 'Se borrará el historial de reproducción (los contadores de reproducciones se mantienen).', { ok: 'Borrar', danger: true })) library.clearHistory(); } } }, 'Borrar')
        ] : []));
        if (!rows.length) { root.appendChild(stateBox({ icon: 'clock', title: 'Sin historial', text: 'Las pistas que reproduzcas aparecerán aquí.' })); return; }
        const tracks = rows.map(r => r.track);
        tl = trackList({ tracks, context: 'history', meta: (t, i) => fmtDate(rows[i].at), onPlay: (t, i) => player.playList(tracks, i) });
        root.appendChild(h('div', { class: 'libbody' }, tl.el));
    };
    draw();
    const off = bus.on('library:changed', d => { if (!d || d.reason !== 'played') draw(); });
    return () => { off(); tl?.destroy(); };
}
