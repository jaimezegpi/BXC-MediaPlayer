/**
 * Track rows, multi-selection, context menus, "add to playlist" and file info.
 */
import { h, icon, fmtTime, fmtBytes, fmtDate } from '../core/dom.js';
import { vlist } from './vlist.js';
import { sheet, modal, prompt, toast, confirmDialog } from './ui.js';
import { player } from '../player/player.js';
import { library } from '../library/library.js';
import { playlists } from '../playlists/playlists.js';
import { router } from '../core/router.js';
import { bus } from '../core/bus.js';

export function artEl(t, cls = 'row__art') {
    if (t && t.art) {
        const img = h('img', { class: cls, src: t.art, alt: '', loading: 'lazy', decoding: 'async' });
        img.onerror = () => img.replaceWith(h('div', { class: cls + ' row__art--ph', html: icon(t.kind === 'video' ? 'video' : 'note') }));
        return img;
    }
    return h('div', { class: cls + ' row__art--ph', html: icon(t && t.kind === 'video' ? 'video' : 'note') });
}

const QUALITY = { hires: 'HI-RES', lossless: 'LOSSLESS', high: 'HQ', standard: '', low: 'LQ' };
const CATS = { music: 'Música', podcast: 'Podcast', audiobook: 'Audiolibro', video: 'Video' };

export function subline(t) {
    const parts = [t.artist || 'Artista desconocido'];
    if (t.album) parts.push(t.album);
    return parts.join(' · ');
}

/**
 * opts: { tracks, onPlay(track, index, list), context, playlistId, numbered, height, sortable }
 */
export function trackList(opts) {
    let tracks = opts.tracks || [];
    const selected = new Set();
    let selecting = false;
    const wrap = h('div', { class: 'tracklist' });
    const bar = h('div', { class: 'selbar', hidden: true });
    wrap.appendChild(bar);

    const renderRow = (t, i) => {
        const cur = player.state.mediaId === t.id;
        const row = h('div', {
            class: 'row' + (cur ? ' is-current' : '') + (selected.has(t.id) ? ' is-selected' : '') + (t.missing ? ' is-missing' : ''),
            role: 'button', tabindex: 0, dataset: { id: t.id }
        },
        selecting ? h('div', { class: 'row__num' }, h('div', { class: 'row__check' })) : opts.numbered ? h('div', { class: 'row__num' }, String(i + 1).padStart(2, '0')) : artEl(t),
        h('div', { class: 'row__main' },
            h('div', { class: 'row__title' }, t.title || t.name),
            h('div', { class: 'row__sub' }, t.missing ? '⚠ Archivo inaccesible' : subline(t))),
        h('div', { class: 'row__meta' }, [QUALITY[t.quality] ? h('span', { class: 'badge', style: { marginRight: '8px' } }, QUALITY[t.quality]) : null, fmtTime(t.durationMs)]),
        h('button', { class: 'row__more', 'aria-label': 'Más acciones', html: icon('more'), on: { click: e => { e.stopPropagation(); trackMenu(t, { ...opts, index: i, list: tracks }); } } })
        );
        let pressT;
        row.addEventListener('click', () => {
            if (selecting) { toggleSel(t.id); return; }
            if (opts.onPlay) opts.onPlay(t, i, tracks);
            else player.playList(tracks, i);
        });
        row.addEventListener('contextmenu', e => { e.preventDefault(); startSelect(t.id); });
        row.addEventListener('touchstart', () => { pressT = setTimeout(() => startSelect(t.id), 550); }, { passive: true });
        row.addEventListener('touchend', () => clearTimeout(pressT));
        row.addEventListener('touchmove', () => clearTimeout(pressT), { passive: true });
        row.addEventListener('keydown', e => { if (e.key === 'Enter') row.click(); });
        return row;
    };

    const list = vlist({ items: tracks, rowHeight: document.body.classList.contains('layout-compact') ? 48 : 56, render: renderRow, height: opts.height });
    wrap.appendChild(list.el);

    function startSelect(id) {
        selecting = true;
        if (id) selected.add(id);
        updateBar();
        list.refresh();
    }
    function stopSelect() { selecting = false; selected.clear(); updateBar(); list.refresh(); }
    function toggleSel(id) {
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        if (!selected.size) return stopSelect();
        updateBar();
        list.refresh();
    }
    function selTracks() { return tracks.filter(t => selected.has(t.id)); }
    function updateBar() {
        bar.hidden = !selecting;
        if (!selecting) return;
        bar.innerHTML = '';
        const btn = (ic, label, fn) => h('button', { class: 'icon-btn', title: label, 'aria-label': label, html: icon(ic), on: { click: fn } });
        bar.append(
            btn('close', 'Cancelar', stopSelect),
            h('span', { class: 'grow' }, `${selected.size} seleccionados`),
            btn('select', 'Seleccionar todo', () => { tracks.forEach(t => selected.add(t.id)); updateBar(); list.refresh(); }),
            btn('play', 'Reproducir', () => { player.playList(selTracks(), 0); stopSelect(); }),
            btn('queue', 'A la cola', () => { player.enqueue(selTracks()); stopSelect(); }),
            btn('layers', 'A playlist', () => { addToPlaylistDialog(selTracks().map(t => t.id)); stopSelect(); }),
            btn('heart', 'Favoritos', async () => { await library.updateMany([...selected], { favorite: true }); toast('Agregados a favoritos'); stopSelect(); }),
            opts.context === 'playlist'
                ? btn('trash', 'Quitar de la playlist', async () => {
                    const pl = playlists.get(opts.playlistId);
                    pl.trackIds = pl.trackIds.filter(id => !selected.has(id));
                    await playlists.save(pl); stopSelect();
                })
                : btn('trash', 'Quitar de la biblioteca', async () => {
                    if (await confirmDialog('Quitar de la biblioteca', `${selected.size} elementos irán a la papelera de la biblioteca (los archivos no se borran del dispositivo).`)) {
                        await library.remove([...selected]); stopSelect();
                    }
                })
        );
    }

    const offState = bus.on('player:track', () => list.refresh());
    return {
        el: wrap,
        setTracks(next) { tracks = next; list.setItems(next); },
        scrollToCurrent() { const i = tracks.findIndex(t => t.id === player.state.mediaId); if (i >= 0) list.scrollTo(i); },
        destroy() { offState(); list.destroy(); }
    };
}

export function trackMenu(t, ctx = {}) {
    sheet({
        title: t.title || t.name, sub: subline(t),
        items: [
            { icon: 'play', label: 'Reproducir', onClick: () => ctx.list ? player.playList(ctx.list, ctx.index ?? 0) : player.playTrack(t) },
            { icon: 'next', label: 'Reproducir a continuación', onClick: () => player.enqueue([t], true) },
            { icon: 'queue', label: 'Agregar a la cola', onClick: () => player.enqueue([t]) },
            { icon: 'layers', label: 'Agregar a playlist…', onClick: () => addToPlaylistDialog([t.id]) },
            { icon: t.favorite ? 'heartFill' : 'heart', label: t.favorite ? 'Quitar de favoritos' : 'Agregar a favoritos', onClick: () => library.toggleFavorite(t.id) },
            t.album ? { icon: 'disc', label: 'Ir al álbum', onClick: () => router.go('group', { type: 'album', key: albumKey(t) }) } : null,
            t.artist ? { icon: 'user', label: 'Ir al artista', onClick: () => router.go('group', { type: 'artist', key: norm(t.artist) }) } : null,
            { icon: 'folder', label: 'Ir a la carpeta', onClick: () => router.go('group', { type: 'folder', key: t.folder || '/' }) },
            { icon: 'edit', label: 'Cambiar categoría…', onClick: () => categoryDialog(t) },
            t.kind === 'video' ? { icon: 'video', label: 'Ver video', onClick: async () => { await player.playTrack(t, ctx.list); setTimeout(() => player.openVideo(), 400); } } : null,
            { icon: 'info', label: 'Información del archivo', onClick: () => fileInfo(t) },
            ctx.context === 'playlist' ? { icon: 'trash', label: 'Quitar de esta playlist', danger: true, onClick: () => playlists.removeAt(ctx.playlistId, ctx.index) } : null,
            ctx.context === 'queue' ? { icon: 'trash', label: 'Quitar de la cola', danger: true, onClick: () => player.removeAt(ctx.index) } : null,
            ctx.context !== 'queue' ? { icon: 'trash', label: 'Quitar de la biblioteca', danger: true, onClick: () => library.remove([t.id]).then(() => toast('Movido a la papelera de la biblioteca')) } : null
        ]
    });
}

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const albumKey = t => norm(t.album) + '|' + norm(t.albumArtist || t.artist);

export async function addToPlaylistDialog(ids) {
    const lists = playlists.manual();
    sheet({
        title: 'Agregar a playlist', sub: `${ids.length} elemento(s)`,
        items: [
            { icon: 'plus', label: 'Nueva playlist…', onClick: async () => {
                const name = await prompt('Nueva playlist', { placeholder: 'Nombre' });
                if (!name) return;
                await playlists.create(name, { trackIds: ids });
                toast(`Playlist “${name}” creada`);
            } },
            ...lists.map(p => ({ icon: 'layers', label: `${p.name}  (${p.trackIds.length})`, onClick: async () => {
                const n = await playlists.addTracks(p.id, ids);
                toast(n ? `${n} agregados a “${p.name}”` : 'Ya estaban en la playlist');
            } }))
        ]
    });
}

function categoryDialog(t) {
    sheet({
        title: 'Categoría', sub: t.title,
        items: [
            ...Object.entries(CATS).map(([k, v]) => ({ icon: t.category === k ? 'check' : 'chevron', label: v, onClick: () => library.update(t.id, { category: k, categoryLocked: true }) })),
            { icon: 'refresh', label: 'Automática', onClick: () => library.update(t.id, { categoryLocked: false, genre: t.genre }) }
        ]
    });
}

export function fileInfo(t) {
    const rows = [
        ['Título', t.title], ['Artista', t.artist], ['Álbum', t.album], ['Artista del álbum', t.albumArtist], ['Género', t.genre],
        ['Año', t.year || ''], ['Pista', t.track || ''], ['Duración', fmtTime(t.durationMs)], ['Tipo', t.kind === 'video' ? `Video ${t.width ? t.width + '×' + t.height : ''}` : 'Audio'],
        ['Categoría', CATS[t.category]], ['Formato', `${(t.ext || '').toUpperCase()} ${t.mime ? '· ' + t.mime : ''}`],
        ['Bitrate', t.bitrate ? Math.round(t.bitrate / 1000) + ' kbps' : '—'], ['Sample rate', t.sampleRate ? (t.sampleRate / 1000).toFixed(1) + ' kHz' : '—'],
        ['Bits', t.bitsPerSample || '—'], ['Calidad', QUALITY[t.quality] || 'Estándar'], ['Tamaño', fmtBytes(t.size)],
        ['Archivo', t.name], ['Carpeta', t.folder], ['Origen', { saf: 'Selector de archivos (SAF)', mediastore: 'MediaStore', share: 'Compartido', web: 'Navegador' }[t.source] || t.source],
        ['Agregado', fmtDate(t.addedAt)], ['Reproducciones', t.playCount || 0], ['Última vez', fmtDate(t.lastPlayed)],
        ['Estado', t.missing ? 'Inaccesible' : t.playError ? 'Error de reproducción: ' + t.playError : 'OK'], ['URI', t.uri]
    ];
    modal({
        title: 'Información del archivo', wide: true,
        body: h('dl', { class: 'kv' }, rows.filter(r => r[1] !== undefined && r[1] !== '').flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))]))
    });
}
