/**
 * Playlists: manual (ordered track ids) and smart (rule based, evaluated live).
 * Import / export as M3U8 and BXC JSON.
 */
import { db } from '../database/db.js';
import { bus } from '../core/bus.js';
import { library, norm, extOf } from '../library/library.js';
import { uid } from '../core/dom.js';

const lists = new Map();

/** Fields a smart rule can test. */
export const RULE_FIELDS = {
    kind: { label: 'Tipo de archivo', type: 'enum', options: [['audio', 'Audio'], ['video', 'Video']] },
    category: { label: 'Categoría', type: 'enum', options: [['music', 'Música'], ['podcast', 'Podcast'], ['audiobook', 'Audiolibro'], ['video', 'Video']] },
    ext: { label: 'Extensión', type: 'text' },
    artist: { label: 'Artista', type: 'text' },
    album: { label: 'Álbum', type: 'text' },
    genre: { label: 'Género', type: 'text' },
    folder: { label: 'Carpeta de origen', type: 'text' },
    durationMin: { label: 'Duración (min)', type: 'number' },
    addedDays: { label: 'Agregado hace (días)', type: 'number' },
    quality: { label: 'Calidad de audio', type: 'enum', options: [['hires', 'Hi-Res'], ['lossless', 'Lossless'], ['high', 'Alta (≥256k)'], ['standard', 'Estándar'], ['low', 'Baja (<128k)']] },
    playCount: { label: 'Reproducciones', type: 'number' },
    favorite: { label: 'Favorito', type: 'bool' }
};
export const RULE_OPS = {
    text: [['contains', 'contiene'], ['is', 'es'], ['not', 'no es'], ['starts', 'empieza con']],
    enum: [['is', 'es'], ['not', 'no es']],
    number: [['gt', 'mayor que'], ['lt', 'menor que'], ['is', 'igual a']],
    bool: [['is', 'es']]
};

function fieldValue(t, field) {
    switch (field) {
        case 'durationMin': return (t.durationMs || 0) / 60000;
        case 'addedDays': return (Date.now() - (t.addedAt || 0)) / 86400000;
        case 'ext': return t.ext || extOf(t.name);
        default: return t[field];
    }
}

export function testRule(t, r) {
    const def = RULE_FIELDS[r.field];
    if (!def) return true;
    const v = fieldValue(t, r.field);
    if (def.type === 'number') {
        const n = +r.value;
        if (r.op === 'gt') return v > n;
        if (r.op === 'lt') return v < n;
        return Math.round(v) === n;
    }
    if (def.type === 'bool') return !!v === (r.value === true || r.value === 'true');
    const a = norm(v), b = norm(r.value);
    if (r.op === 'contains') return a.includes(b);
    if (r.op === 'starts') return a.startsWith(b);
    if (r.op === 'not') return a !== b;
    return a === b;
}

export function evaluateSmart(pl) {
    const rules = pl.rules || [];
    let res = library.all().filter(t => !t.missing && (pl.match === 'any' ? rules.some(r => testRule(t, r)) : rules.every(r => testRule(t, r))));
    res = library.sort(res, pl.sort || 'title', pl.sortDir || 1);
    if (pl.limit > 0) res = res.slice(0, pl.limit);
    return res;
}

/** Built-in automatic playlists (by content type). Not stored, always current. */
export const AUTO = [
    { id: 'auto:recent', name: 'Agregados recientemente', icon: 'clock', smart: true, auto: true, rules: [{ field: 'addedDays', op: 'lt', value: 30 }], sort: 'added' },
    { id: 'auto:top', name: 'Más reproducidas', icon: 'bolt', smart: true, auto: true, rules: [{ field: 'playCount', op: 'gt', value: 0 }], sort: 'plays', limit: 100 },
    { id: 'auto:fav', name: 'Favoritos', icon: 'heart', smart: true, auto: true, rules: [{ field: 'favorite', op: 'is', value: true }], sort: 'artist' },
    { id: 'auto:lossless', name: 'Lossless / Hi-Res', icon: 'wave', smart: true, auto: true, match: 'any', rules: [{ field: 'quality', op: 'is', value: 'lossless' }, { field: 'quality', op: 'is', value: 'hires' }], sort: 'artist' },
    { id: 'auto:long', name: 'Sesiones largas (+10 min)', icon: 'timer', smart: true, auto: true, rules: [{ field: 'durationMin', op: 'gt', value: 10 }, { field: 'kind', op: 'is', value: 'audio' }], sort: 'duration' },
    { id: 'auto:podcasts', name: 'Podcasts', icon: 'mic', smart: true, auto: true, rules: [{ field: 'category', op: 'is', value: 'podcast' }], sort: 'added' },
    { id: 'auto:books', name: 'Audiolibros', icon: 'book', smart: true, auto: true, rules: [{ field: 'category', op: 'is', value: 'audiobook' }], sort: 'album' },
    { id: 'auto:videos', name: 'Videos', icon: 'video', smart: true, auto: true, rules: [{ field: 'kind', op: 'is', value: 'video' }], sort: 'added' }
];

function changed() { bus.emit('playlists:changed'); }

export const playlists = {
    async load() {
        lists.clear();
        for (const p of await db.getAll('playlists')) lists.set(p.id, p);
        changed();
    },
    all() { return Array.from(lists.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); },
    manual() { return this.all().filter(p => !p.smart); },
    smart() { return this.all().filter(p => p.smart); },
    get(id) { return lists.get(id) || AUTO.find(a => a.id === id); },

    tracksOf(pl) {
        if (!pl) return [];
        if (pl.smart) return evaluateSmart(pl);
        return (pl.trackIds || []).map(id => library.get(id)).filter(t => t && !t.removed);
    },

    async create(name, { smart = false, rules = [], match = 'all', sort = 'title', limit = 0, trackIds = [] } = {}) {
        const p = { id: uid('pl'), name: name || 'Nueva playlist', smart, rules, match, sort, limit, trackIds, createdAt: Date.now(), updatedAt: Date.now() };
        lists.set(p.id, p);
        await db.put('playlists', p);
        changed();
        return p;
    },
    async save(p) {
        p.updatedAt = Date.now();
        lists.set(p.id, p);
        await db.put('playlists', p);
        changed();
        return p;
    },
    async rename(id, name) { const p = lists.get(id); if (p) { p.name = name; await this.save(p); } },
    async remove(id) { lists.delete(id); await db.del('playlists', id); changed(); },
    async addTracks(id, ids) {
        const p = lists.get(id);
        if (!p || p.smart) return 0;
        const set = new Set(p.trackIds);
        let n = 0;
        for (const t of ids) if (!set.has(t)) { p.trackIds.push(t); set.add(t); n++; }
        await this.save(p);
        return n;
    },
    async removeAt(id, index) { const p = lists.get(id); if (p) { p.trackIds.splice(index, 1); await this.save(p); } },
    async move(id, from, to) {
        const p = lists.get(id);
        if (!p) return;
        const [m] = p.trackIds.splice(from, 1);
        p.trackIds.splice(to, 0, m);
        await this.save(p);
    },
    async duplicate(id) {
        const src = this.get(id);
        const tracks = this.tracksOf(src);
        return this.create(src.name + ' (copia)', { trackIds: tracks.map(t => t.id) });
    },

    exportM3U(pl) {
        const lines = ['#EXTM3U', `#PLAYLIST:${pl.name}`, '#EXTENC:UTF-8', '# BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.'];
        for (const t of this.tracksOf(pl)) {
            lines.push(`#EXTINF:${Math.round((t.durationMs || 0) / 1000)},${t.artist ? t.artist + ' - ' : ''}${t.title}`);
            lines.push(t.uri);
        }
        return lines.join('\n') + '\n';
    },
    exportJSON(pl) {
        const tracks = this.tracksOf(pl);
        return JSON.stringify({
            format: 'bxc-playlist', version: 1, app: 'BXC-MediaPlayer', author: 'BXC Jaime A. Zegpi B.',
            name: pl.name, smart: !!pl.smart, rules: pl.rules || [], match: pl.match, sort: pl.sort, limit: pl.limit,
            tracks: tracks.map(t => ({ uri: t.uri, title: t.title, artist: t.artist, album: t.album, durationMs: t.durationMs, name: t.name }))
        }, null, 2);
    },
    /** Imports M3U/M3U8 or BXC JSON text. Entries are matched by URI, then by file name, then by title+artist. */
    async importText(text, fallbackName = 'Importada') {
        const byName = new Map(), byTA = new Map();
        for (const t of library.all()) {
            byName.set(norm(t.name), t);
            byTA.set(norm(t.title) + '|' + norm(t.artist), t);
        }
        const match = e => library.byUri(e.uri || '') || byName.get(norm(String(e.uri || e.name || '').split(/[\\/]/).pop())) || byTA.get(norm(e.title) + '|' + norm(e.artist));
        let name = fallbackName, entries = [], smart = null;
        const trimmed = text.trim();
        if (trimmed.startsWith('{')) {
            const j = JSON.parse(trimmed);
            if (j.format !== 'bxc-playlist') throw new Error('No es una playlist BXC');
            name = String(j.name || name).slice(0, 120);
            if (j.smart) smart = { rules: (j.rules || []).filter(r => RULE_FIELDS[r.field]), match: j.match, sort: j.sort, limit: j.limit };
            entries = (j.tracks || []).slice(0, 20000);
        } else {
            let pending = {};
            for (const raw of trimmed.split(/\r?\n/)) {
                const line = raw.trim();
                if (!line) continue;
                if (line.startsWith('#PLAYLIST:')) name = line.slice(10).trim() || name;
                else if (line.startsWith('#EXTINF:')) {
                    const info = line.replace(/^#EXTINF:[^,]*,/, '');
                    const [a, ...rest] = info.split(' - ');
                    pending = rest.length ? { artist: a, title: rest.join(' - ') } : { title: info };
                } else if (!line.startsWith('#')) { entries.push({ ...pending, uri: line }); pending = {}; }
            }
        }
        if (smart) return { playlist: await this.create(name, { smart: true, ...smart }), matched: 0, total: 0 };
        const ids = [];
        for (const e of entries) { const t = match(e); if (t) ids.push(t.id); }
        const pl = await this.create(name, { trackIds: ids });
        return { playlist: pl, matched: ids.length, total: entries.length };
    }
};
