/**
 * Media library: in-memory index over the IndexedDB "tracks" store.
 * Track = { id, uri, name, title, artist, album, albumArtist, genre, year, track,
 *           durationMs, mime, ext, size, bitrate, sampleRate, bitsPerSample,
 *           kind: audio|video, category: music|podcast|audiobook|video,
 *           folder, source: saf|mediastore|share|web, tree, addedAt, modified,
 *           playCount, lastPlayed, favorite, removed, missing, art, artPath, dupOf }
 */
import { db } from '../database/db.js';
import { bus } from '../core/bus.js';
import { settings } from '../core/settings.js';
import { hashId } from '../core/dom.js';

const tracks = new Map();
let historyCache = [];
let loaded = false;

export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const LOSSLESS = new Set(['flac', 'wav', 'alac', 'aiff', 'aif', 'ape', 'wv']);

export function extOf(name) {
    const m = /\.([a-z0-9]{1,5})$/i.exec(name || '');
    return m ? m[1].toLowerCase() : '';
}

export function prettyTitle(name) {
    return String(name || '').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_]+/g, ' ').replace(/^\d{1,3}[\s.\-_]+/, '').trim() || name;
}

export function categorize(t) {
    if (t.categoryLocked && t.category) return t.category;
    if (t.kind === 'video') return 'video';
    const g = norm(t.genre), f = norm(t.folder);
    const minPod = settings.get('library.podcastMinMs');
    if (t.isAudiobook || t.ext === 'm4b' || /audiobook|audiolibro|audio libro|spoken|hoerbuch/.test(g) || /audiobook|audiolibro|audiolibros/.test(f)) return 'audiobook';
    if (t.isPodcast || /podcast/.test(g) || /podcast/.test(f)) return 'podcast';
    if (settings.get('library.autoCategorize') && /speech|talk|news|radio/.test(g) && t.durationMs > minPod) return 'podcast';
    return 'music';
}

export function quality(t) {
    if (LOSSLESS.has(t.ext) || /flac|wav|alac/.test(t.mime || '')) {
        return (t.sampleRate > 48000 || t.bitsPerSample > 16) ? 'hires' : 'lossless';
    }
    if ((t.bitrate || 0) >= 256000) return 'high';
    if ((t.bitrate || 0) > 0 && t.bitrate < 128000) return 'low';
    return 'standard';
}

/** Builds a track record from scanner/importer data (keeps user fields of an existing record). */
export function makeTrack(src, prev) {
    const id = prev?.id || hashId(src.uri);
    const ext = extOf(src.name || src.uri);
    const t = {
        ...(prev || {}),
        id,
        uri: src.uri,
        name: src.name || prev?.name || '',
        title: src.title || prev?.title || prettyTitle(src.name || ''),
        artist: src.artist || prev?.artist || '',
        album: src.album || prev?.album || '',
        albumArtist: src.albumArtist || prev?.albumArtist || '',
        genre: src.genre || prev?.genre || '',
        year: parseInt(src.year || prev?.year, 10) || 0,
        track: parseInt(String(src.track || prev?.track || '').split('/')[0], 10) || 0,
        durationMs: src.durationMs || prev?.durationMs || 0,
        mime: src.mime || prev?.mime || '',
        ext,
        size: src.size || prev?.size || 0,
        bitrate: src.bitrate || prev?.bitrate || 0,
        sampleRate: src.sampleRate || prev?.sampleRate || 0,
        bitsPerSample: src.bitsPerSample || prev?.bitsPerSample || 0,
        width: src.width || prev?.width || 0,
        height: src.height || prev?.height || 0,
        kind: src.kind || prev?.kind || ((src.mime || '').startsWith('video/') || /^(mp4|mkv|webm|mov|m4v|3gp)$/.test(ext) ? 'video' : 'audio'),
        folder: src.folder || prev?.folder || '/',
        source: src.source || prev?.source || 'saf',
        tree: src.tree || prev?.tree || '',
        addedAt: prev?.addedAt || src.addedAt || Date.now(),
        modified: src.modified || prev?.modified || 0,
        playCount: prev?.playCount || 0,
        lastPlayed: prev?.lastPlayed || 0,
        favorite: prev?.favorite || false,
        removed: false,
        missing: false,
        art: src.art || prev?.art || '',
        artPath: src.artPath || prev?.artPath || '',
        isPodcast: src.isPodcast ?? prev?.isPodcast ?? false,
        isAudiobook: src.isAudiobook ?? prev?.isAudiobook ?? false,
        metaDone: !!(src.metaDone || prev?.metaDone)
    };
    if (t.kind === 'video' && t.mime.startsWith('audio/')) t.kind = 'audio';
    t.category = categorize(t);
    t.quality = quality(t);
    return t;
}

export function dupKey(t) {
    return `${norm(t.title)}|${norm(t.artist)}|${Math.round((t.durationMs || 0) / 2000)}`;
}

const visible = () => Array.from(tracks.values()).filter(t => !t.removed);

function groupBy(list, keyFn, labelFn) {
    const m = new Map();
    for (const t of list) {
        const k = keyFn(t);
        if (!m.has(k)) m.set(k, { key: k, name: labelFn(t), tracks: [], art: '', durationMs: 0 });
        const g = m.get(k);
        g.tracks.push(t);
        g.durationMs += t.durationMs || 0;
        if (!g.art && t.art) g.art = t.art;
    }
    return Array.from(m.values()).sort((a, b) => norm(a.name).localeCompare(norm(b.name)));
}

const SORTS = {
    title: (a, b) => norm(a.title).localeCompare(norm(b.title)),
    artist: (a, b) => norm(a.artist).localeCompare(norm(b.artist)) || norm(a.album).localeCompare(norm(b.album)) || (a.track - b.track),
    album: (a, b) => norm(a.album).localeCompare(norm(b.album)) || (a.track - b.track) || norm(a.title).localeCompare(norm(b.title)),
    added: (a, b) => b.addedAt - a.addedAt,
    duration: (a, b) => b.durationMs - a.durationMs,
    plays: (a, b) => b.playCount - a.playCount,
    recent: (a, b) => b.lastPlayed - a.lastPlayed,
    year: (a, b) => b.year - a.year,
    size: (a, b) => b.size - a.size,
    track: (a, b) => (a.track - b.track) || norm(a.title).localeCompare(norm(b.title)),
    folder: (a, b) => norm(a.folder).localeCompare(norm(b.folder)) || norm(a.name).localeCompare(norm(b.name))
};

let changeT;
function changed(detail) {
    clearTimeout(changeT);
    changeT = setTimeout(() => bus.emit('library:changed', detail), 60);
}

export const library = {
    async load() {
        const all = await db.getAll('tracks');
        tracks.clear();
        for (const t of all) tracks.set(t.id, t);
        historyCache = await db.recentHistory(500);
        loaded = true;
        changed({ reason: 'load' });
    },
    get loaded() { return loaded; },
    get size() { return visible().length; },
    get: id => tracks.get(id),
    byUri(uri) { return tracks.get(hashId(uri)); },
    all({ includeRemoved = false } = {}) { return includeRemoved ? Array.from(tracks.values()) : visible(); },
    removed() { return Array.from(tracks.values()).filter(t => t.removed); },
    missing() { return visible().filter(t => t.missing); },

    async upsertMany(list) {
        for (const t of list) tracks.set(t.id, t);
        await db.putMany('tracks', list);
        changed({ reason: 'upsert', count: list.length });
    },
    async update(id, patch) {
        const t = tracks.get(id);
        if (!t) return;
        Object.assign(t, patch);
        if ('genre' in patch || 'folder' in patch || 'category' in patch) { t.category = categorize(t); }
        await db.put('tracks', t);
        changed({ reason: 'update', id });
        return t;
    },
    async updateMany(ids, patchFn) {
        const out = [];
        for (const id of ids) {
            const t = tracks.get(id);
            if (!t) continue;
            Object.assign(t, typeof patchFn === 'function' ? patchFn(t) : patchFn);
            out.push(t);
        }
        await db.putMany('tracks', out);
        changed({ reason: 'update' });
    },
    /** Soft delete: the track goes to the library trash and can be restored. */
    remove(ids) { return this.updateMany(ids, { removed: true, removedAt: Date.now() }); },
    restore(ids) { return this.updateMany(ids, { removed: false, removedAt: 0 }); },
    async purge(ids) {
        for (const id of ids) tracks.delete(id);
        await db.delMany('tracks', ids);
        changed({ reason: 'purge' });
    },
    async clearAll() {
        tracks.clear();
        await db.clear('tracks');
        changed({ reason: 'clear' });
    },

    toggleFavorite(id) {
        const t = tracks.get(id);
        if (t) return this.update(id, { favorite: !t.favorite });
    },
    async markPlayed(id) {
        const t = tracks.get(id);
        if (!t) return;
        t.playCount = (t.playCount || 0) + 1;
        t.lastPlayed = Date.now();
        await db.put('tracks', t);
        const row = { trackId: id, at: Date.now() };
        await db.put('history', row);
        historyCache.unshift(row);
        if (historyCache.length > 500) historyCache.length = 500;
        changed({ reason: 'played', id });
    },
    async clearHistory() {
        await db.clear('history');
        historyCache = [];
        changed({ reason: 'history' });
    },
    history() {
        return historyCache.map(r => ({ ...r, track: tracks.get(r.trackId) })).filter(r => r.track && !r.track.removed);
    },

    sort(list, key = 'title', dir = 1) {
        const fn = SORTS[key] || SORTS.title;
        const out = list.slice().sort(fn);
        return dir < 0 ? out.reverse() : out;
    },
    sortKeys: Object.keys(SORTS),

    songs() { return visible().filter(t => t.kind === 'audio'); },
    videos() { return visible().filter(t => t.kind === 'video'); },
    category(cat) { return visible().filter(t => t.category === cat); },
    favorites() { return visible().filter(t => t.favorite); },
    recentlyPlayed(n = 50) { return visible().filter(t => t.lastPlayed).sort(SORTS.recent).slice(0, n); },
    recentlyAdded(n = 100) { return visible().slice().sort(SORTS.added).slice(0, n); },
    mostPlayed(n = 50) { return visible().filter(t => t.playCount).sort(SORTS.plays).slice(0, n); },

    albums() {
        return groupBy(this.songs().filter(t => t.album), t => norm(t.album) + '|' + norm(t.albumArtist || t.artist), t => t.album)
            .map(g => ({ ...g, artist: g.tracks[0].albumArtist || g.tracks[0].artist, year: g.tracks[0].year, tracks: g.tracks.sort(SORTS.track) }));
    },
    artists() { return groupBy(this.songs().filter(t => t.artist), t => norm(t.artist), t => t.artist); },
    genres() { return groupBy(visible().filter(t => t.genre), t => norm(t.genre), t => t.genre); },
    folders() { return groupBy(visible(), t => t.folder || '/', t => t.folder || '/'); },

    group(type, key) {
        const groups = type === 'album' ? this.albums() : type === 'artist' ? this.artists() : type === 'genre' ? this.genres() : this.folders();
        return groups.find(g => g.key === key);
    },

    search(q, list = visible()) {
        const terms = norm(q).split(/\s+/).filter(Boolean);
        if (!terms.length) return list;
        return list.filter(t => {
            const hay = norm(`${t.title} ${t.artist} ${t.album} ${t.genre} ${t.name} ${t.folder} ${t.year || ''} ${t.ext}`);
            return terms.every(x => hay.includes(x));
        });
    },

    /** Groups of tracks that look like the same recording. */
    duplicates() {
        const m = new Map();
        for (const t of visible()) {
            if (!t.title) continue;
            const k = dupKey(t);
            if (!m.has(k)) m.set(k, []);
            m.get(k).push(t);
        }
        return Array.from(m.values()).filter(g => g.length > 1);
    },

    stats() {
        const v = visible();
        return {
            tracks: v.filter(t => t.kind === 'audio').length,
            videos: v.filter(t => t.kind === 'video').length,
            albums: this.albums().length,
            artists: this.artists().length,
            genres: this.genres().length,
            folders: this.folders().length,
            podcasts: v.filter(t => t.category === 'podcast').length,
            audiobooks: v.filter(t => t.category === 'audiobook').length,
            favorites: v.filter(t => t.favorite).length,
            durationMs: v.reduce((s, t) => s + (t.durationMs || 0), 0),
            bytes: v.reduce((s, t) => s + (t.size || 0), 0),
            missing: v.filter(t => t.missing).length,
            removed: tracks.size - v.length
        };
    },

    /** Re-applies automatic categories (after settings change). */
    async recategorize() {
        const list = Array.from(tracks.values());
        for (const t of list) { t.category = categorize(t); t.quality = quality(t); }
        await db.putMany('tracks', list);
        changed({ reason: 'recategorize' });
    }
};
