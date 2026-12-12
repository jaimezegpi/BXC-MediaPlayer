/**
 * IndexedDB storage layer.
 * Stores: tracks (library), playlists, history, plugins, kv.
 */
const NAME = 'bxc-mediaplayer';
const VERSION = 1;
let dbp;

function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(NAME, VERSION);
        req.onupgradeneeded = () => {
            const d = req.result;
            if (!d.objectStoreNames.contains('tracks')) {
                const s = d.createObjectStore('tracks', { keyPath: 'id' });
                s.createIndex('uri', 'uri', { unique: false });
            }
            if (!d.objectStoreNames.contains('playlists')) d.createObjectStore('playlists', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('history')) {
                const s = d.createObjectStore('history', { keyPath: 'k', autoIncrement: true });
                s.createIndex('at', 'at');
            }
            if (!d.objectStoreNames.contains('plugins')) d.createObjectStore('plugins', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'key' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB bloqueado'));
    });
    return dbp;
}

function tx(store, mode, fn) {
    return open().then(d => new Promise((resolve, reject) => {
        const t = d.transaction(store, mode);
        const s = t.objectStore(store);
        let result;
        Promise.resolve(fn(s)).then(r => { result = r; });
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('Transacción abortada'));
    }));
}

const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const db = {
    open,
    getAll: store => tx(store, 'readonly', s => req2p(s.getAll())),
    get: (store, key) => tx(store, 'readonly', s => req2p(s.get(key))),
    put: (store, val) => tx(store, 'readwrite', s => { s.put(val); }),
    putMany: (store, vals) => tx(store, 'readwrite', s => { for (const v of vals) s.put(v); }),
    del: (store, key) => tx(store, 'readwrite', s => { s.delete(key); }),
    delMany: (store, keys) => tx(store, 'readwrite', s => { for (const k of keys) s.delete(k); }),
    clear: store => tx(store, 'readwrite', s => { s.clear(); }),
    count: store => tx(store, 'readonly', s => req2p(s.count())),
    async kvGet(key, def = null) { const r = await this.get('kv', key); return r ? r.value : def; },
    kvSet(key, value) { return this.put('kv', { key, value }); },
    /** Last N history rows, newest first. */
    recentHistory: (limit = 300) => tx('history', 'readonly', s => new Promise((res, rej) => {
        const out = [];
        const r = s.index('at').openCursor(null, 'prev');
        r.onsuccess = () => {
            const c = r.result;
            if (!c || out.length >= limit) return res(out);
            out.push(c.value);
            c.continue();
        };
        r.onerror = () => rej(r.error);
    })),
    async estimate() {
        if (navigator.storage?.estimate) return navigator.storage.estimate();
        return { usage: 0, quota: 0 };
    }
};
