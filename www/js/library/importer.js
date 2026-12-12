/**
 * Import & indexing pipeline.
 *   files / folder (Storage Access Framework) / MediaStore / shared intents
 *   → fast insert → background metadata + artwork enrichment (batched)
 * Also: sources registry, rescans, accessibility check, exclusions, duplicates.
 */
import { native } from '../native/bridge.js';
import { library, makeTrack, norm } from './library.js';
import { db } from '../database/db.js';
import { bus } from '../core/bus.js';
import { settings } from '../core/settings.js';
import { log } from '../core/log.js';
import { hashId, uid } from '../core/dom.js';

export const status = { running: false, phase: '', done: 0, total: 0, added: 0, updated: 0, dups: 0, errors: 0 };
let enriching = false;

function progress(patch) {
    Object.assign(status, patch);
    bus.emit('import:progress', { ...status });
}

function excluded(folder) {
    const ex = settings.get('library.excluded') || [];
    const f = norm(folder);
    return ex.some(e => e && (f === norm(e) || f.startsWith(norm(e).replace(/\/$/, '') + '/')));
}

export async function sources() { return (await db.kvGet('sources', [])) || []; }
async function saveSources(list) { await db.kvSet('sources', list); bus.emit('sources:changed', list); }

/** Inserts/updates tracks from raw scanner items. Returns {added, updated, dups}. */
export async function ingest(items, { restore = true } = {}) {
    const skipDup = settings.get('library.skipDuplicates');
    const existingByNameSize = new Map();
    for (const t of library.all()) existingByNameSize.set(`${norm(t.name)}|${t.size}`, t);
    const out = [];
    let added = 0, updated = 0, dups = 0;
    for (const it of items) {
        if (!it || !it.uri) continue;
        if (excluded(it.folder || '/')) continue;
        const prev = library.get(hashId(it.uri));
        if (!prev && skipDup && it.size) {
            const d = existingByNameSize.get(`${norm(it.name)}|${it.size}`);
            if (d && d.uri !== it.uri) { dups++; continue; }
        }
        const t = makeTrack(it, prev);
        if (prev && prev.removed && !restore) t.removed = true;
        if (prev) updated++; else added++;
        out.push(t);
        existingByNameSize.set(`${norm(t.name)}|${t.size}`, t);
    }
    if (out.length) await library.upsertMany(out);
    enrich();
    return { added, updated, dups, tracks: out };
}

/** Background metadata/artwork extraction for tracks not yet analysed. */
export async function enrich() {
    if (enriching) return;
    enriching = true;
    try {
        const eco = settings.get('profile') === 'eco';
        const batch = eco ? 6 : 12;
        let done = 0;
        for (;;) {
            const todo = library.all().filter(t => !t.metaDone && !t.missing);
            if (!todo.length) break;
            progress({ phase: 'metadata', done, total: done + todo.length });
            const slice = todo.slice(0, batch);
            let res = [];
            try { res = await native.metadata(slice.map(t => t.uri), true); }
            catch (e) { log.warn('metadata batch: ' + e); res = slice.map(t => ({ uri: t.uri, ok: false })); }
            const upd = [];
            for (const m of res) {
                const t = library.byUri(m.uri);
                if (!t) continue;
                if (m.ok) {
                    const nt = makeTrack({ ...t, ...pickMeta(m), name: m.name || t.name, size: m.size || t.size, metaDone: true }, t);
                    upd.push(nt);
                } else {
                    upd.push({ ...t, metaDone: true, metaError: m.error || 'unreadable' });
                }
            }
            await library.upsertMany(upd);
            done += slice.length;
            progress({ phase: 'metadata', done });
            await new Promise(r => setTimeout(r, eco ? 400 : 60));
        }
    } finally {
        enriching = false;
        progress({ phase: 'idle', running: false });
    }
}

function pickMeta(m) {
    const o = {};
    for (const k of ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'track', 'mime', 'durationMs', 'bitrate', 'sampleRate', 'bitsPerSample', 'kind', 'width', 'height', 'art', 'artPath']) {
        if (m[k] !== undefined && m[k] !== null && m[k] !== '') o[k] = m[k];
    }
    return o;
}

async function run(phase, fn) {
    progress({ running: true, phase, done: 0, total: 0, added: 0, updated: 0, dups: 0, errors: 0 });
    try {
        const r = await fn();
        progress({ running: false, phase: 'done', added: r.added || 0, updated: r.updated || 0, dups: r.dups || 0 });
        return r;
    } catch (e) {
        progress({ running: false, phase: 'error', errors: 1 });
        throw e;
    }
}

export function importFiles() {
    return run('files', async () => {
        const items = await native.pickFiles(['audio/*', 'video/*'], true);
        progress({ total: items.length });
        return ingest(items.map(i => ({ ...i, source: i.source || 'saf' })));
    });
}

export function importFolder() {
    return run('folder', async () => {
        const res = await native.pickFolder(settings.get('library.excluded'));
        progress({ total: res.files.length });
        const list = await sources();
        const name = decodeURIComponent(String(res.tree).split('/').pop() || 'Carpeta').replace(/^primary:/, '');
        if (!list.find(s => s.uri === res.tree)) list.push({ id: uid('src'), type: 'tree', uri: res.tree, name, addedAt: Date.now() });
        const src = list.find(s => s.uri === res.tree);
        src.lastScan = Date.now();
        src.count = res.files.length;
        await saveSources(list);
        return ingest(res.files.map(f => ({ ...f, source: f.source || 'saf' })));
    });
}

export async function ensureMediaPermission() {
    let p = await native.checkPermissions();
    if (!p.media) p = await native.requestPermissions('media');
    return !!p.media;
}

export function importMediaStore(kinds = ['audio', 'video']) {
    return run('mediastore', async () => {
        if (!(await ensureMediaPermission())) {
            const e = new Error('PERMISSION_DENIED');
            e.code = 'PERMISSION_DENIED';
            throw e;
        }
        let items = [];
        for (const k of kinds) items = items.concat(await native.mediaStore(k));
        progress({ total: items.length });
        const list = await sources();
        if (!list.find(s => s.type === 'mediastore')) list.push({ id: uid('src'), type: 'mediastore', uri: 'mediastore', name: 'Almacenamiento del dispositivo (MediaStore)', addedAt: Date.now() });
        const src = list.find(s => s.type === 'mediastore');
        src.lastScan = Date.now();
        src.count = items.length;
        await saveSources(list);
        const r = await ingest(items, { restore: false });
        // Tracks of this source that disappeared from MediaStore → missing.
        const seen = new Set(items.map(i => hashId(i.uri)));
        const gone = library.all().filter(t => t.source === 'mediastore' && !seen.has(t.id)).map(t => t.id);
        if (gone.length) await library.updateMany(gone, { missing: true });
        return r;
    });
}

/** Rescans every registered source (folders and MediaStore). */
export function rescanAll() {
    return run('rescan', async () => {
        const list = await sources();
        let added = 0, updated = 0, dups = 0;
        for (const s of list) {
            try {
                if (s.type === 'mediastore') {
                    if (!(await ensureMediaPermission())) continue;
                    const items = (await native.mediaStore('audio')).concat(await native.mediaStore('video'));
                    const r = await ingest(items, { restore: false });
                    added += r.added; updated += r.updated; dups += r.dups;
                    const seen = new Set(items.map(i => hashId(i.uri)));
                    const gone = library.all().filter(t => t.source === 'mediastore' && !seen.has(t.id)).map(t => t.id);
                    if (gone.length) await library.updateMany(gone, { missing: true });
                    s.count = items.length;
                } else if (s.type === 'tree') {
                    const files = await native.scanTree(s.uri, settings.get('library.excluded'));
                    const r = await ingest(files, { restore: false });
                    added += r.added; updated += r.updated; dups += r.dups;
                    const seen = new Set(files.map(i => hashId(i.uri)));
                    const gone = library.all().filter(t => t.tree === s.uri && !seen.has(t.id)).map(t => t.id);
                    if (gone.length) await library.updateMany(gone, { missing: true });
                    s.count = files.length;
                }
                s.lastScan = Date.now();
                s.error = '';
            } catch (e) {
                s.error = String(e?.message || e);
                log.warn(`rescan ${s.name}: ${s.error}`);
            }
        }
        await saveSources(list);
        return { added, updated, dups };
    });
}

export async function removeSource(id, { removeTracks = false } = {}) {
    const list = await sources();
    const s = list.find(x => x.id === id);
    if (!s) return;
    if (removeTracks) {
        const ids = library.all().filter(t => (s.type === 'mediastore' ? t.source === 'mediastore' : t.tree === s.uri)).map(t => t.id);
        await library.remove(ids);
    }
    if (s.type === 'tree') { try { await native.releaseUri(s.uri); } catch { /* ignore */ } }
    await saveSources(list.filter(x => x.id !== id));
}

/** Checks every track URI is still readable; flags the unreadable ones as missing. */
export function verifyLibrary() {
    return run('verify', async () => {
        const all = library.all();
        progress({ total: all.length });
        let missing = 0;
        for (let i = 0; i < all.length; i += 40) {
            const slice = all.slice(i, i + 40);
            const res = await native.checkUris(slice.map(t => t.uri));
            const updates = [];
            slice.forEach((t, k) => {
                const m = !res[k];
                if (m) missing++;
                if (!!t.missing !== m) updates.push(t.id);
            });
            for (const id of updates) {
                const t = library.get(id);
                await library.update(id, { missing: !t.missing });
            }
            progress({ done: Math.min(all.length, i + 40) });
        }
        return { added: 0, updated: missing, dups: 0, missing };
    });
}

/** Soft-removes tracks living in excluded folders. */
export async function applyExclusions() {
    const ids = library.all().filter(t => excluded(t.folder || '/')).map(t => t.id);
    if (ids.length) await library.updateMany(ids, { removed: true, removedAt: Date.now(), removedReason: 'excluded' });
    return ids.length;
}

/** Imports items received from another app (share / open with). */
export async function ingestShared(items) {
    const r = await ingest(items.map(i => ({ ...i, source: 'share', folder: 'Compartidos' })));
    return r.tracks.length ? r.tracks : items.map(i => library.byUri(i.uri)).filter(Boolean);
}
