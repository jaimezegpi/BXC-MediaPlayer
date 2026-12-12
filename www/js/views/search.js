/**
 * SEARCH — global incremental search across tracks, videos, albums, artists, genres,
 * folders and playlists, with type filter.
 */
import { h, icon, debounce } from '../core/dom.js';
import { router } from '../core/router.js';
import { library, norm } from '../library/library.js';
import { playlists } from '../playlists/playlists.js';
import { player } from '../player/player.js';
import { pageHeader, stateBox } from '../components/ui.js';
import { trackList, artEl } from '../components/tracks.js';
import { segmented } from './shared.js';

export function render(root, params) {
    let q = params.q || '', type = params.type || 'all', tl = null;
    const input = h('input', { class: 'input', type: 'search', placeholder: 'Título, artista, álbum, género, carpeta, extensión…', value: q, autocomplete: 'off', 'aria-label': 'Buscar' });
    const results = h('div');
    root.append(pageHeader('Buscar', 'Global search'),
        h('div', { class: 'search', style: { marginBottom: '12px' } }, h('span', { html: icon('search') }), input),
        segmented([['all', 'Todo'], ['audio', 'Audio'], ['video', 'Video'], ['groups', 'Álbumes/Artistas'], ['playlists', 'Playlists']], type, v => { type = v; run(); }),
        h('div', { style: { height: '12px' } }), results);

    const groupRow = (ic, title, sub, onClick, art) => h('button', { class: 'row', style: { width: '100%', textAlign: 'left' }, on: { click: onClick } },
        art || h('div', { class: 'row__art row__art--ph', html: icon(ic) }),
        h('div', { class: 'row__main' }, h('div', { class: 'row__title' }, title), h('div', { class: 'row__sub' }, sub)),
        h('div', { class: 'row__meta', html: icon('chevron') }));

    function run() {
        tl?.destroy(); tl = null;
        results.innerHTML = '';
        history.replaceState(null, '', `#/search?q=${encodeURIComponent(q)}${type !== 'all' ? '&type=' + type : ''}`);
        if (!q.trim()) { results.appendChild(stateBox({ icon: 'search', title: 'Búsqueda incremental', text: `Escribe para buscar en ${library.size} elementos. Puedes combinar palabras: “daft 2001 flac”.` })); return; }
        const nq = norm(q);
        const sec = (t, n) => h('div', { class: 'sec-h' }, t, h('span', { class: 'sec-h__line' }), h('span', { class: 'sec-h__count' }, String(n)));

        if (type === 'all' || type === 'groups') {
            const albums = library.albums().filter(g => norm(g.name + ' ' + g.artist).includes(nq)).slice(0, 12);
            const artists = library.artists().filter(g => norm(g.name).includes(nq)).slice(0, 12);
            const genres = library.genres().filter(g => norm(g.name).includes(nq)).slice(0, 8);
            const folders = library.folders().filter(g => norm(g.name).includes(nq)).slice(0, 8);
            if (artists.length) results.append(sec('Artistas', artists.length), ...artists.map(g => groupRow('user', g.name, `${g.tracks.length} pistas`, () => router.go('group', { type: 'artist', key: g.key }))));
            if (albums.length) results.append(sec('Álbumes', albums.length), ...albums.map(g => groupRow('disc', g.name, g.artist || '', () => router.go('group', { type: 'album', key: g.key }), artEl(g.tracks[0]))));
            if (genres.length) results.append(sec('Géneros', genres.length), ...genres.map(g => groupRow('wave', g.name, `${g.tracks.length} pistas`, () => router.go('group', { type: 'genre', key: g.key }))));
            if (folders.length) results.append(sec('Carpetas', folders.length), ...folders.map(g => groupRow('folder', g.name, `${g.tracks.length} archivos`, () => router.go('group', { type: 'folder', key: g.key }))));
        }
        if (type === 'all' || type === 'playlists') {
            const pls = playlists.all().filter(p => norm(p.name).includes(nq));
            if (pls.length) results.append(sec('Playlists', pls.length), ...pls.map(p => groupRow(p.smart ? 'bolt' : 'layers', p.name, p.smart ? 'Inteligente' : `${p.trackIds.length} pistas`, () => router.go('playlist', { id: p.id }))));
        }
        if (type !== 'groups' && type !== 'playlists') {
            let base = library.all();
            if (type === 'audio') base = library.songs();
            if (type === 'video') base = library.videos();
            const tracks = library.sort(library.search(q, base), 'title');
            results.append(sec(type === 'video' ? 'Videos' : 'Pistas', tracks.length));
            if (tracks.length) {
                tl = trackList({ tracks, context: 'library', onPlay: (t, i) => player.playList(tracks, i) });
                results.appendChild(h('div', { class: 'libbody', style: { height: Math.min(tracks.length * 56 + 4, 560) + 'px' } }, tl.el));
            }
        }
        if (!results.children.length || (results.children.length === 1 && type !== 'groups')) {
            if (!results.querySelector('.row')) results.appendChild(stateBox({ icon: 'search', title: 'Sin resultados', text: `Nada coincide con “${q}”.` }));
        }
    }
    input.addEventListener('input', debounce(() => { q = input.value; run(); }, 160));
    run();
    setTimeout(() => input.focus(), 60);
    return () => tl?.destroy();
}
