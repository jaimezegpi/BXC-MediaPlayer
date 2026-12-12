/**
 * PLAYLISTS — list, manual playlist editor (reorder, remove, rename, export/import),
 * smart playlist rule editor and automatic playlists.
 */
import { h, icon, fmtTime, fmtDuration } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { router } from '../core/router.js';
import { playlists, AUTO, RULE_FIELDS, RULE_OPS } from '../playlists/playlists.js';
import { player } from '../player/player.js';
import { native } from '../native/bridge.js';
import { pageHeader, prompt, toast, confirmDialog, sheet, stateBox, modal } from '../components/ui.js';
import { trackList, artEl, trackMenu, subline } from '../components/tracks.js';
import { sortableList } from '../components/sortable.js';
import { saveText } from './shared.js';
import { library } from '../library/library.js';

export function render(root) {
    const draw = () => {
        root.innerHTML = '';
        root.append(pageHeader('Playlists', 'Manual · Smart · Auto', [
            h('button', { class: 'btn btn--sm btn--primary', html: icon('plus'), on: { click: createManual } }, 'Nueva'),
            h('button', { class: 'btn btn--sm', html: icon('bolt'), on: { click: () => router.go('playlist-edit', { id: 'new' }) } }, 'Inteligente'),
            h('button', { class: 'btn btn--sm', html: icon('import'), on: { click: importPlaylist } }, 'Importar')
        ]));
        const item = (p, n) => h('button', { class: 'linkrow', on: { click: () => router.go('playlist', { id: p.id }) } },
            h('span', { html: icon(p.icon || (p.smart ? 'bolt' : 'layers')) }),
            h('div', {}, h('div', { class: 'linkrow__title', style: { textTransform: 'none', letterSpacing: '.02em' } }, p.name), h('div', { class: 'linkrow__desc' }, `${n} elementos${p.smart ? ' · inteligente' : ''}`)),
            h('span', { class: 'linkrow__go', html: icon('chevron') }));
        const manual = playlists.manual(), smart = playlists.smart();
        root.append(h('div', { class: 'sec-h' }, 'Mis playlists', h('span', { class: 'sec-h__line' }), h('span', { class: 'sec-h__count' }, String(manual.length))),
            manual.length ? h('div', { class: 'linklist' }, manual.map(p => item(p, p.trackIds.length))) : stateBox({ icon: 'layers', title: 'Sin playlists', text: 'Crea una playlist o agrega pistas desde el menú ⋮ de cualquier canción.' }),
            h('div', { class: 'sec-h' }, 'Inteligentes', h('span', { class: 'sec-h__line' }), h('span', { class: 'sec-h__count' }, String(smart.length))),
            smart.length ? h('div', { class: 'linklist' }, smart.map(p => item(p, playlists.tracksOf(p).length))) : h('p', { class: 'dim', style: { fontSize: 'var(--fs-s)' } }, 'Reglas por tipo, extensión, artista, álbum, género, duración, fecha, calidad, reproducciones, favoritos o carpeta.'),
            h('div', { class: 'sec-h' }, 'Automáticas', h('span', { class: 'sec-h__line' })),
            h('div', { class: 'linklist' }, AUTO.map(p => item(p, playlists.tracksOf(p).length))));
    };
    draw();
    const offs = [bus.on('playlists:changed', draw), bus.on('library:changed', draw)];
    return () => offs.forEach(f => f());
}

async function createManual() {
    const name = await prompt('Nueva playlist', { placeholder: 'Nombre' });
    if (!name) return;
    const p = await playlists.create(name);
    router.go('playlist', { id: p.id });
}

async function importPlaylist() {
    try {
        const files = await native.pickFiles(['audio/x-mpegurl', 'audio/mpegurl', 'application/vnd.apple.mpegurl', 'application/json', 'text/plain', '*/*'], false);
        if (!files.length) return;
        const text = await native.readText(files[0].uri, 4 * 1024 * 1024);
        const r = await playlists.importText(text, (files[0].name || 'Importada').replace(/\.[^.]+$/, ''));
        toast(r.total ? `Importada: ${r.matched}/${r.total} pistas encontradas en la biblioteca` : 'Playlist importada');
        router.go('playlist', { id: r.playlist.id });
    } catch (e) { if (String(e) !== 'CANCELLED') toast('No se pudo importar: ' + (e.message || e), { error: true }); }
}

/** PLAYLIST DETAIL (manual: editable, smart/auto: live) */
export function renderPlaylist(root, params) {
    const pl = playlists.get(params.id);
    if (!pl) { root.appendChild(stateBox({ icon: 'alert', title: 'Playlist no encontrada', actions: [{ label: 'Volver', onClick: () => router.go('playlists') }] })); return; }
    let editing = false;
    let cleanup = null;
    const draw = () => {
        cleanup?.();
        root.innerHTML = '';
        const tracks = playlists.tracksOf(pl);
        const dur = tracks.reduce((s, t) => s + (t.durationMs || 0), 0);
        root.append(pageHeader(pl.name, pl.auto ? 'Playlist automática' : pl.smart ? 'Playlist inteligente' : 'Playlist', [
            h('button', { class: 'btn btn--sm btn--primary', html: icon('play'), on: { click: () => player.playList(tracks, 0, { shuffle: false }) } }, 'Reproducir'),
            h('button', { class: 'btn btn--sm', html: icon('shuffle'), on: { click: () => player.playList(tracks, 0, { shuffle: true }) } }, 'Aleatorio'),
            h('button', { class: 'icon-btn', 'aria-label': 'Opciones', html: icon('more'), on: { click: options } })
        ]), h('div', { class: 'label', style: { marginBottom: '12px' } }, `${tracks.length} elementos · ${fmtDuration(dur)}`));

        if (!pl.smart) {
            root.appendChild(h('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } },
                h('button', { class: 'btn btn--sm' + (editing ? ' btn--primary' : ''), html: icon('edit'), on: { click: () => { editing = !editing; draw(); } } }, editing ? 'Listo' : 'Editar / reordenar'),
                h('button', { class: 'btn btn--sm', html: icon('plus'), on: { click: () => router.go('library', { tab: 'tracks' }) } }, 'Agregar canciones')));
        }
        if (!tracks.length) {
            root.appendChild(stateBox({ icon: 'layers', title: 'Playlist vacía', text: pl.smart ? 'Ninguna pista cumple las reglas.' : 'Agrega pistas desde la biblioteca (menú ⋮ → Agregar a playlist).' }));
            return;
        }
        if (editing && !pl.smart) {
            const s = sortableList({
                items: tracks.slice(),
                renderRow: (t, i) => h('div', { class: 'row' },
                    h('div', { class: 'row__num qrow-drag', 'data-handle': '', html: icon('drag') }),
                    h('div', { class: 'row__main' }, h('div', { class: 'row__title' }, t.title), h('div', { class: 'row__sub' }, subline(t))),
                    h('div', { class: 'row__meta' }, fmtTime(t.durationMs)),
                    h('button', { class: 'row__more', 'aria-label': 'Quitar', html: icon('close'), on: { click: () => playlists.removeAt(pl.id, i) } })),
                onMove: (from, to) => playlists.move(pl.id, from, to)
            });
            root.appendChild(s.el);
        } else {
            const tl = trackList({ tracks, context: pl.smart ? 'library' : 'playlist', playlistId: pl.id, onPlay: (t, i) => player.playList(tracks, i) });
            root.appendChild(h('div', { class: 'libbody' }, tl.el));
            cleanup = () => tl.destroy();
        }
    };

    function options() {
        sheet({
            title: pl.name,
            items: [
                !pl.auto ? { icon: 'edit', label: pl.smart ? 'Editar reglas' : 'Renombrar', onClick: async () => {
                    if (pl.smart) return router.go('playlist-edit', { id: pl.id });
                    const n = await prompt('Renombrar', { value: pl.name });
                    if (n) { await playlists.rename(pl.id, n); draw(); }
                } } : null,
                { icon: 'layers', label: 'Duplicar como playlist manual', onClick: async () => { const p = await playlists.duplicate(pl.id); router.go('playlist', { id: p.id }); } },
                { icon: 'queue', label: 'Agregar todo a la cola', onClick: () => player.enqueue(playlists.tracksOf(pl)) },
                { icon: 'export', label: 'Exportar M3U8', onClick: () => saveText(`${pl.name}.m3u8`, 'audio/x-mpegurl', playlists.exportM3U(pl)) },
                { icon: 'code', label: 'Exportar JSON (BXC)', onClick: () => saveText(`${pl.name}.bxcplaylist.json`, 'application/json', playlists.exportJSON(pl)) },
                !pl.auto ? { icon: 'trash', label: 'Eliminar playlist', danger: true, onClick: async () => {
                    if (await confirmDialog('Eliminar playlist', `“${pl.name}” se eliminará. Las canciones no se tocan.`, { ok: 'Eliminar', danger: true })) { await playlists.remove(pl.id); router.go('playlists', {}, { replace: true }); }
                } } : null
            ]
        });
    }
    draw();
    const offs = [bus.on('playlists:changed', () => { if (!editing) draw(); }), bus.on('library:changed', () => { if (!editing) draw(); })];
    return () => { offs.forEach(f => f()); cleanup?.(); };
}

/** SMART PLAYLIST EDITOR */
export function renderSmartEditor(root, params) {
    const existing = params.id !== 'new' ? playlists.get(params.id) : null;
    const pl = existing ? JSON.parse(JSON.stringify(existing)) : { name: 'Nueva inteligente', smart: true, rules: [{ field: 'genre', op: 'contains', value: '' }], match: 'all', sort: 'title', limit: 0 };
    const name = h('input', { class: 'input', value: pl.name, maxlength: 80 });
    const rulesBox = h('div', { class: 'stack' });
    const preview = h('div', { class: 'label' });
    const matchSel = h('select', { class: 'select' }, h('option', { value: 'all', selected: pl.match !== 'any' }, 'Cumplir TODAS las reglas'), h('option', { value: 'any', selected: pl.match === 'any' }, 'Cumplir ALGUNA regla'));
    const sortSel = h('select', { class: 'select' }, library.sortKeys.map(k => h('option', { value: k, selected: pl.sort === k }, k)));
    const limit = h('input', { class: 'input', type: 'number', min: 0, max: 5000, value: pl.limit || 0 });

    const upd = () => { pl.name = name.value; pl.match = matchSel.value; pl.sort = sortSel.value; pl.limit = +limit.value || 0; preview.textContent = `${playlists.tracksOf(pl).length} pistas coinciden`; };
    function drawRules() {
        rulesBox.innerHTML = '';
        pl.rules.forEach((r, i) => {
            const def = RULE_FIELDS[r.field];
            const field = h('select', { class: 'select' }, Object.entries(RULE_FIELDS).map(([k, d]) => h('option', { value: k, selected: k === r.field }, d.label)));
            const op = h('select', { class: 'select' }, RULE_OPS[def.type].map(([k, l]) => h('option', { value: k, selected: k === r.op }, l)));
            let val;
            if (def.type === 'enum') val = h('select', { class: 'select' }, def.options.map(([k, l]) => h('option', { value: k, selected: k === r.value }, l)));
            else if (def.type === 'bool') val = h('select', { class: 'select' }, h('option', { value: 'true', selected: String(r.value) === 'true' }, 'Sí'), h('option', { value: 'false', selected: String(r.value) === 'false' }, 'No'));
            else val = h('input', { class: 'input', type: def.type === 'number' ? 'number' : 'text', value: r.value ?? '' });
            field.onchange = () => { r.field = field.value; const d = RULE_FIELDS[r.field]; r.op = RULE_OPS[d.type][0][0]; r.value = d.type === 'enum' ? d.options[0][0] : d.type === 'bool' ? true : ''; drawRules(); upd(); };
            op.onchange = () => { r.op = op.value; upd(); };
            val.oninput = val.onchange = () => { r.value = def.type === 'bool' ? val.value === 'true' : val.value; upd(); };
            rulesBox.appendChild(h('div', { class: 'panel', style: { display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr)) auto', alignItems: 'center' } },
                field, op, val, h('button', { class: 'icon-btn', 'aria-label': 'Quitar regla', html: icon('close'), on: { click: () => { pl.rules.splice(i, 1); drawRules(); upd(); } } })));
        });
    }
    root.append(pageHeader(existing ? 'Editar inteligente' : 'Nueva inteligente', 'Smart playlist'),
        h('div', { class: 'field' }, h('div', { class: 'field__label' }, 'Nombre'), name),
        h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('div', { class: 'field__label' }, 'Coincidencia'), matchSel),
            h('div', { class: 'field' }, h('div', { class: 'field__label' }, 'Ordenar por'), sortSel),
            h('div', { class: 'field' }, h('div', { class: 'field__label' }, 'Límite (0 = sin límite)'), limit)),
        h('div', { class: 'sec-h' }, 'Reglas', h('span', { class: 'sec-h__line' }), preview),
        rulesBox,
        h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' } },
            h('button', { class: 'btn btn--sm', html: icon('plus'), on: { click: () => { pl.rules.push({ field: 'artist', op: 'contains', value: '' }); drawRules(); upd(); } } }, 'Agregar regla'),
            h('span', { style: { flex: 1 } }),
            h('button', { class: 'btn', on: { click: () => router.back() } }, 'Cancelar'),
            h('button', { class: 'btn btn--primary', on: { click: async () => {
                upd();
                const saved = existing ? await playlists.save(Object.assign(existing, pl)) : await playlists.create(pl.name, pl);
                toast('Playlist guardada');
                router.go('playlist', { id: saved.id }, { replace: true });
            } } }, 'Guardar')));
    [name, matchSel, sortSel, limit].forEach(e => e.addEventListener('input', upd));
    drawRules();
    upd();
}

export { artEl, trackMenu, modal };
