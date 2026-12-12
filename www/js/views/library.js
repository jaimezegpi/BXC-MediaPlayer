/**
 * LIBRARY — all songs, videos, albums, artists, genres, folders, podcasts,
 * audiobooks, favorites, history, recently played, recently added, full library.
 * Incremental search, filters, sorting, multi-select, context menus.
 */
import { h, icon, debounce, fmtDuration, fmtDate } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { router } from '../core/router.js';
import { library } from '../library/library.js';
import { player } from '../player/player.js';
import { settings } from '../core/settings.js';
import { trackList, artEl } from '../components/tracks.js';
import { stateBox, pageHeader, sheet } from '../components/ui.js';
import { generatedArt } from './player.js';

export const TABS = [
    ['tracks', 'Canciones'], ['videos', 'Videos'], ['albums', 'Álbumes'], ['artists', 'Artistas'], ['genres', 'Géneros'],
    ['folders', 'Carpetas'], ['podcasts', 'Podcasts'], ['audiobooks', 'Audiolibros'], ['favorites', 'Favoritos'],
    ['history', 'Historial'], ['recent', 'Recientes'], ['added', 'Agregados'], ['all', 'Biblioteca completa']
];
const GROUP_TABS = { albums: 'album', artists: 'artist', genres: 'genre', folders: 'folder' };
const SORTS = [['title', 'Título'], ['artist', 'Artista'], ['album', 'Álbum'], ['added', 'Fecha de incorporación'], ['duration', 'Duración'], ['plays', 'Reproducciones'], ['recent', 'Última reproducción'], ['year', 'Año'], ['size', 'Tamaño'], ['folder', 'Carpeta']];
const FILTERS = [['all', 'Todo'], ['hires', 'Hi-Res'], ['lossless', 'Lossless'], ['high', 'HQ'], ['low', 'LQ'], ['missing', 'Inaccesibles'], ['err', 'Con errores']];

function listFor(tab) {
    switch (tab) {
        case 'videos': return library.videos();
        case 'podcasts': return library.category('podcast');
        case 'audiobooks': return library.category('audiobook');
        case 'favorites': return library.favorites();
        case 'history': return library.history().map(r => r.track);
        case 'recent': return library.recentlyPlayed(200);
        case 'added': return library.recentlyAdded(300);
        case 'all': return library.all();
        default: return library.songs().filter(t => t.category === 'music');
    }
}

export function render(root, params) {
    const tab = TABS.find(t => t[0] === params.tab) ? params.tab : 'tracks';
    let q = params.q || '';
    let filter = 'all';
    const sortKey = settings.get('library.sort')?.[tab] || (tab === 'added' ? 'added' : tab === 'history' || tab === 'recent' ? null : 'title');
    let sort = sortKey;
    let dir = 1;

    root.appendChild(pageHeader(TABS.find(t => t[0] === tab)[1], 'Library', [
        h('button', { class: 'btn btn--sm', html: icon('import'), on: { click: () => router.go('import') } }, 'Importar')
    ]));
    root.appendChild(h('div', { class: 'chips', style: { marginBottom: '14px' } },
        TABS.map(([id, label]) => h('button', { class: 'chip' + (id === tab ? ' is-active' : ''), on: { click: () => router.go('library', { tab: id }, { replace: true }) } }, label))));

    const body = h('div', { class: 'libbody' });

    if (!library.size) {
        root.appendChild(stateBox({
            icon: 'folder', title: 'Biblioteca vacía',
            text: 'Selecciona archivos, carpetas completas o escanea el almacenamiento del dispositivo para indexar tu música y videos.',
            actions: [{ label: 'Importar ahora', primary: true, onClick: () => router.go('import') }]
        }));
        const off = bus.on('library:changed', () => { if (library.size) router.refresh(); });
        return off;
    }

    // ---------- grouped tabs (albums / artists / genres / folders)
    if (GROUP_TABS[tab]) {
        const type = GROUP_TABS[tab];
        const search = h('input', { placeholder: 'Filtrar…', value: q, 'aria-label': 'Filtrar' });
        root.appendChild(h('div', { class: 'libtools' }, h('label', { class: 'search', html: icon('search') }, search)));
        const grid = h('div', { class: 'cards' });
        body.appendChild(grid);
        root.appendChild(body);
        const draw = () => {
            const groups = (type === 'album' ? library.albums() : type === 'artist' ? library.artists() : type === 'genre' ? library.genres() : library.folders())
                .filter(g => !q || g.name.toLowerCase().includes(q.toLowerCase()));
            grid.innerHTML = '';
            if (!groups.length) { grid.appendChild(stateBox({ icon: 'search', title: 'Sin resultados' })); return; }
            const frag = document.createDocumentFragment();
            for (const g of groups.slice(0, 600)) {
                const artBox = h('div', { class: 'card__art' });
                if (g.art) artBox.appendChild(h('img', { src: g.art, alt: '', loading: 'lazy' }));
                else if (type === 'album') { const c = h('canvas'); generatedArt(c, g.name); artBox.appendChild(c); }
                else artBox.appendChild(h('div', { class: 'ph', html: icon(type === 'artist' ? 'user' : type === 'genre' ? 'dots' : 'folder') }));
                frag.appendChild(h('button', { class: 'card', on: { click: () => router.go('group', { type, key: g.key }) } },
                    artBox,
                    h('div', { class: 'card__title' }, type === 'folder' ? g.name.split('/').pop() || '/' : g.name),
                    h('div', { class: 'card__sub' }, type === 'album' ? `${g.artist || ''} · ${g.tracks.length} pistas` : type === 'folder' ? g.name : `${g.tracks.length} elementos · ${fmtDuration(g.durationMs)}`)));
            }
            grid.appendChild(frag);
        };
        search.addEventListener('input', debounce(() => { q = search.value; draw(); }, 120));
        draw();
        return bus.on('library:changed', draw);
    }

    // ---------- track tabs
    const search = h('input', { placeholder: 'Buscar en esta vista…', value: q, 'aria-label': 'Buscar' });
    const sortSel = h('select', { class: 'select', style: { width: 'auto' }, 'aria-label': 'Ordenar' },
        h('option', { value: '' }, tab === 'history' || tab === 'recent' ? 'Orden: cronológico' : 'Ordenar…'),
        SORTS.map(([k, l]) => h('option', { value: k, selected: k === sort }, l)));
    const dirBtn = h('button', { class: 'icon-btn', 'aria-label': 'Invertir orden', html: icon('refresh'), on: { click: () => { dir = -dir; draw(); } } });
    const filterBtn = h('button', { class: 'btn btn--sm', html: icon('eq'), on: { click: () => sheet({ title: 'Filtrar', items: FILTERS.map(([k, l]) => ({ icon: k === filter ? 'check' : 'chevron', label: l, onClick: () => { filter = k; filterBtn.lastChild.textContent = l; draw(); } })) }) } }, h('span', {}, 'Todo'));
    const countEl = h('span', { class: 'label' });
    root.appendChild(h('div', { class: 'libtools' },
        h('label', { class: 'search', html: icon('search') }, search), sortSel, dirBtn, filterBtn));
    const playAll = h('button', { class: 'btn btn--sm btn--primary', html: icon('play'), on: { click: () => player.playList(current, 0, { shuffle: false }) } }, 'Reproducir');
    const shuffleAll = h('button', { class: 'btn btn--sm', html: icon('shuffle'), on: { click: () => player.playList(current, 0, { shuffle: true }) } }, 'Aleatorio');
    root.appendChild(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap' } }, playAll, shuffleAll,
        tab === 'history' ? h('button', { class: 'btn btn--sm', on: { click: () => library.clearHistory() } }, 'Limpiar historial') : null,
        h('span', { style: { flex: 1 } }), countEl));
    root.appendChild(body);

    let current = [];
    const tl = trackList({ tracks: [], context: 'library' });
    body.appendChild(tl.el);

    function draw() {
        let list = listFor(tab);
        if (q) list = library.search(q, list);
        if (filter === 'missing') list = list.filter(t => t.missing);
        else if (filter === 'err') list = list.filter(t => t.playError || t.metaError);
        else if (filter !== 'all') list = list.filter(t => t.quality === filter);
        if (sort) list = library.sort(list, sort, dir);
        else if (dir < 0) list = list.slice().reverse();
        current = list;
        countEl.textContent = `${list.length} elementos`;
        tl.setTracks(list);
        if (!list.length) body.querySelector('.state')?.remove(), body.appendChild(stateBox({ icon: 'search', title: q ? 'Sin resultados' : 'Nada por aquí todavía', text: q ? `No hay coincidencias para “${q}”.` : emptyText(tab) }));
        else body.querySelector('.state')?.remove();
    }
    search.addEventListener('input', debounce(() => { q = search.value; draw(); }, 100));
    sortSel.addEventListener('change', () => {
        sort = sortSel.value || null;
        const s = { ...(settings.get('library.sort') || {}) };
        s[tab] = sort;
        settings.set('library.sort', s);
        draw();
    });
    draw();
    const off = bus.on('library:changed', debounce(draw, 200));
    return () => { off(); tl.destroy(); };
}

function emptyText(tab) {
    return {
        favorites: 'Marca pistas con ♥ para verlas aquí.',
        history: 'Lo que escuches quedará registrado aquí.',
        recent: 'Aún no has reproducido nada.',
        podcasts: 'Los archivos con género “Podcast” o en carpetas de podcasts aparecen aquí automáticamente.',
        audiobooks: 'Los archivos .m4b, género “Audiobook” o carpetas de audiolibros aparecen aquí.',
        videos: 'Importa videos (MP4, MKV, WebM…) para verlos aquí.'
    }[tab] || 'Importa contenido para empezar.';
}

/** GROUP DETAIL — album / artist / genre / folder */
export function renderGroup(root, params) {
    const g = library.group(params.type, params.key);
    if (!g) {
        root.appendChild(stateBox({ icon: 'alert', title: 'No encontrado', text: 'El grupo ya no existe en la biblioteca.', actions: [{ label: 'Volver', onClick: () => router.back() }] }));
        return;
    }
    const label = { album: 'Álbum', artist: 'Artista', genre: 'Género', folder: 'Carpeta' }[params.type];
    const artBox = h('div', { class: 'card__art' });
    if (g.art) artBox.appendChild(h('img', { src: g.art, alt: '' }));
    else { const c = h('canvas'); generatedArt(c, g.name); artBox.appendChild(c); }
    const first = g.tracks[0] || {};
    root.appendChild(h('div', { class: 'detail-h' }, artBox, h('div', {},
        h('div', { class: 'page-h__sub' }, label),
        h('h1', { class: 'page-h__title' }, params.type === 'folder' ? (g.name.split('/').pop() || '/') : g.name),
        h('div', { class: 'muted', style: { marginTop: '6px', fontSize: 'var(--fs-s)' } },
            [params.type === 'album' ? first.albumArtist || first.artist : null, params.type === 'folder' ? g.name : null, `${g.tracks.length} elementos`, fmtDuration(g.durationMs), first.year && params.type === 'album' ? first.year : null].filter(Boolean).join(' · ')),
        h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' } },
            h('button', { class: 'btn btn--primary btn--sm', html: icon('play'), on: { click: () => player.playList(g.tracks, 0, { shuffle: false }) } }, 'Reproducir'),
            h('button', { class: 'btn btn--sm', html: icon('shuffle'), on: { click: () => player.playList(g.tracks, 0, { shuffle: true }) } }, 'Aleatorio'),
            h('button', { class: 'btn btn--sm', html: icon('queue'), on: { click: () => player.enqueue(g.tracks) } }, 'A la cola'))
    )));
    const tl = trackList({ tracks: params.type === 'album' ? g.tracks : library.sort(g.tracks, params.type === 'folder' ? 'folder' : 'album'), numbered: params.type === 'album', context: 'library' });
    root.appendChild(h('div', { class: 'libbody' }, tl.el));
    return () => tl.destroy();
}

export { fmtDate, artEl };
