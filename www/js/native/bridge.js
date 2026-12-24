/**
 * Native bridge.
 * On Android the real engine is window.BxcMedia (cordova-plugin-bxc-media).
 * In a desktop browser (development / UI testing) a Web engine with the same
 * API is used: HTMLMediaElement + Web Audio AnalyserNode (real signal).
 */
import { log } from '../core/log.js';

let engine = null;

export function initBridge() {
    if (window.BxcMedia && window.cordova) {
        engine = window.BxcMedia;
        engine.isNative = true;
    } else {
        engine = createWebEngine();
        engine.isNative = false;
    }
    return engine;
}

export const native = new Proxy({}, {
    get(_, prop) {
        if (!engine) initBridge();
        return engine[prop];
    }
});

// ---------------------------------------------------------------------------
// Web engine (browser fallback)
// ---------------------------------------------------------------------------
function createWebEngine() {
    const el = document.createElement('video');
    el.preload = 'auto';
    el.playsInline = true;
    el.style.display = 'none';
    document.body.appendChild(el);

    let queue = [], index = 0, shuffle = false, repeat = 0, volume = 1, sleepAt = 0, sleepEot = false;
    let onEvent = () => {}, actx = null, analyser = null, vizTimer = null, queueVersion = 0;
    const fades = { in: 0, out: 0, cross: 0 };

    const emit = (reason) => onEvent(state(reason));
    function state(reason) {
        return {
            type: 'state', reason,
            playing: !el.paused && !el.ended, playWhenReady: !el.paused,
            state: el.readyState >= 2 ? 3 : 2, index, count: queue.length,
            position: Math.round(el.currentTime * 1000), duration: isFinite(el.duration) ? Math.round(el.duration * 1000) : 0,
            shuffle, repeat, speed: el.playbackRate, volume, mediaId: queue[index]?.id || '',
            queueVersion, sleepAt, sleepEndOfTrack: sleepEot, hasVideo: el.videoWidth > 0,
            format: { mime: queue[index]?.mime || '', bitrate: 0, sampleRate: actx ? actx.sampleRate : 0, channels: 2 }
        };
    }

    function load(i, pos = 0, play = true) {
        index = Math.max(0, Math.min(i, queue.length - 1));
        const it = queue[index];
        if (!it) return;
        el.src = it.uri;
        el.currentTime = pos / 1000;
        el.playbackRate = el.playbackRate || 1;
        if (play) doPlay();
        emit('transition');
    }

    function ensureCtx() {
        if (actx) return;
        try {
            actx = new (window.AudioContext || window.webkitAudioContext)();
            const src = actx.createMediaElementSource(el);
            analyser = actx.createAnalyser();
            analyser.fftSize = 2048;
            analyser.smoothingTimeConstant = 0.6;
            src.connect(analyser);
            analyser.connect(actx.destination);
        } catch (e) { log.warn('WebAudio no disponible: ' + e.message); }
    }

    function doPlay() {
        ensureCtx();
        actx?.resume();
        return el.play().catch(e => onEvent({ type: 'error', code: 'PLAY', message: e.message, mediaId: queue[index]?.id }));
    }

    function nextIndex(dir) {
        if (!queue.length) return -1;
        if (shuffle && dir > 0) return Math.floor(Math.random() * queue.length);
        const n = index + dir;
        if (n >= queue.length) return repeat === 2 ? 0 : -1;
        if (n < 0) return repeat === 2 ? queue.length - 1 : 0;
        return n;
    }

    el.addEventListener('play', () => emit('playing'));
    el.addEventListener('pause', () => emit('playing'));
    el.addEventListener('loadedmetadata', () => emit('playback'));
    el.addEventListener('ratechange', () => emit('speed'));
    el.addEventListener('timeupdate', () => {
        if (sleepAt && Date.now() >= sleepAt) { sleepAt = 0; el.pause(); }
    });
    setInterval(() => { if (!el.paused) emit('tick'); }, 1000);
    el.addEventListener('ended', () => {
        if (sleepEot) { sleepEot = false; sleepAt = 0; emit('sleep'); return; }
        if (repeat === 1) { el.currentTime = 0; doPlay(); return; }
        const n = nextIndex(1);
        if (n >= 0) load(n, 0, true); else emit('playback');
    });
    el.addEventListener('error', () => {
        onEvent({ type: 'error', code: 'MEDIA_ERR_' + (el.error?.code || 0), message: el.error?.message || 'Formato no soportado por el navegador', mediaId: queue[index]?.id });
    });

    const ok = v => Promise.resolve(v);
    const pickInput = (accept, multiple, dir) => new Promise((resolve, reject) => {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = accept;
        inp.multiple = multiple;
        if (dir) inp.webkitdirectory = true;
        inp.onchange = () => resolve(Array.from(inp.files || []));
        inp.oncancel = () => reject('CANCELLED');
        inp.click();
    });
    const describe = (f) => ({
        uri: URL.createObjectURL(f), name: f.name, size: f.size, mime: f.type, modified: f.lastModified,
        folder: f.webkitRelativePath ? f.webkitRelativePath.split('/').slice(0, -1).join('/') : 'Navegador', source: 'web'
    });

    return {
        available: true,
        events(cb) { onEvent = cb; setTimeout(() => { cb({ type: 'ready' }); emit('hello'); }, 0); },
        setQueue(items, start = 0, pos = 0, play = true) { queue = items.slice(); queueVersion++; load(start, pos, play); emit('queue'); return ok(); },
        addItems(items, at = -1) {
            const i = at < 0 || at > queue.length ? queue.length : at;
            queue.splice(i, 0, ...items);
            if (i <= index && queue.length > items.length) index += items.length;
            queueVersion++;
            if (queue.length === items.length) load(0, 0, false);
            emit('queue'); return ok();
        },
        moveItem(from, to) {
            const [m] = queue.splice(from, 1); queue.splice(to, 0, m);
            if (index === from) index = to; else if (from < index && to >= index) index--; else if (from > index && to <= index) index++;
            queueVersion++; emit('queue'); return ok();
        },
        removeItem(i) {
            queue.splice(i, 1); queueVersion++;
            if (i < index) index--; else if (i === index) { if (queue.length) load(Math.min(index, queue.length - 1), 0, !el.paused); else el.removeAttribute('src'); }
            emit('queue'); return ok();
        },
        getQueue() { return ok({ items: queue, state: state('query') }); },
        play() { if (!el.src && queue.length) load(index, 0, true); else doPlay(); return ok(); },
        pause() { el.pause(); return ok(); },
        toggle() { if (el.paused) return this.play(); el.pause(); return ok(); },
        stop() { el.pause(); el.currentTime = 0; emit('stop'); return ok(); },
        next() { const n = nextIndex(1); if (n >= 0) load(n, 0, true); return ok(); },
        previous() { if (el.currentTime > 3) el.currentTime = 0; else { const n = nextIndex(-1); if (n >= 0) load(n, 0, true); } return ok(); },
        seek(ms) { el.currentTime = ms / 1000; emit('seek'); return ok(); },
        skipTo(i, pos = 0) { load(i, pos, true); return ok(); },
        setShuffle(v) { shuffle = !!v; emit('shuffle'); return ok(); },
        setRepeat(m) { repeat = m; emit('repeat'); return ok(); },
        setVolume(v) { volume = v; el.volume = v; emit('volume'); return ok(); },
        setSpeed(s) { el.playbackRate = s; return ok(); },
        setFades(i, o, c) { fades.in = i; fades.out = o; fades.cross = c; return ok(); },
        setSleep(ms, eot) { sleepAt = ms ? Date.now() + ms : 0; sleepEot = !!eot; emit('sleep'); return ok(); },
        getState() { return ok(state('query')); },
        setTicks() { return ok(); },
        fxInfo() { return ok({ available: false, enabled: false, bands: [], presets: [], error: 'Ecualizador nativo disponible solo en Android' }); },
        fxEnable() { return this.fxInfo(); }, fxBand: () => ok(), fxPreset() { return this.fxInfo(); }, fxBass: () => ok(), fxVirt: () => ok(),
        setBalance: () => ok(), setPreamp: () => ok(), setTrackGain: () => ok(),
        vizStart(fps, cb) {
            ensureCtx();
            clearInterval(vizTimer);
            const freq = new Float32Array(1024), time = new Float32Array(2048);
            vizTimer = setInterval(() => {
                if (!analyser || el.paused) return;
                analyser.getFloatFrequencyData(freq);
                analyser.getFloatTimeDomainData(time);
                const sr = actx.sampleRate, binHz = sr / 2048, b = [], w = [];
                let sum = 0;
                for (let i = 0; i < 1024; i++) sum += time[i] * time[i];
                for (let k = 0; k < 64; k++) {
                    const lo = 30 * Math.pow(16000 / 30, k / 64), hi = 30 * Math.pow(16000 / 30, (k + 1) / 64);
                    let a = Math.max(1, Math.floor(lo / binHz)), z = Math.max(a, Math.min(1023, Math.ceil(hi / binHz)));
                    let peak = -140;
                    for (let i = a; i <= z; i++) if (freq[i] > peak) peak = freq[i];
                    b.push(Math.max(0, Math.min(255, Math.round(((peak + 95) / 70) * 255))));
                }
                for (let i = 0; i < 128; i++) w.push(Math.round(Math.max(-1, Math.min(1, time[i * 8])) * 127));
                cb({ b, w, r: Math.sqrt(sum / 1024), sr });
            }, 1000 / (fps || 30));
        },
        vizStop() { clearInterval(vizTimer); return ok(); },
        vizLatency: () => ok(),
        openVideo() {
            el.style.cssText = 'display:block;position:fixed;inset:0;width:100%;height:100%;z-index:90;background:#000';
            el.controls = true;
            const close = () => { el.style.display = 'none'; el.controls = false; document.removeEventListener('keydown', esc); };
            const esc = e => { if (e.key === 'Escape') close(); };
            document.addEventListener('keydown', esc);
            el.ondblclick = close;
            return ok();
        },
        async pickFiles(mimes, multiple = true) {
            const files = await pickInput((mimes && mimes.length ? mimes : ['audio/*', 'video/*']).join(','), multiple, false);
            return files.map(describe);
        },
        async pickFolder() {
            const files = await pickInput('', true, true);
            return { tree: 'web:' + Date.now(), files: files.filter(f => /^(audio|video)\//.test(f.type) || /\.(mp3|flac|wav|ogg|opus|m4a|aac|mp4|webm|mkv)$/i.test(f.name)).map(describe) };
        },
        scanTree: () => Promise.reject('Reescanear carpetas requiere Android'),
        listTrees: () => ok([]),
        releaseUri: () => ok(),
        mediaStore: () => Promise.reject('UNSUPPORTED'),
        metadata(uris) {
            return Promise.all(uris.map(uri => new Promise(resolve => {
                const a = document.createElement('video');
                a.preload = 'metadata';
                const done = (extra) => { a.removeAttribute('src'); a.load(); resolve({ uri, ok: true, ...extra }); };
                a.onloadedmetadata = () => done({ durationMs: isFinite(a.duration) ? Math.round(a.duration * 1000) : undefined, kind: a.videoWidth > 0 ? 'video' : 'audio', width: a.videoWidth || undefined, height: a.videoHeight || undefined });
                a.onerror = () => resolve({ uri, ok: false, error: 'No se pudo leer' });
                setTimeout(() => done({}), 4000);
                a.src = uri;
            })));
        },
        checkUris(uris) { return Promise.all(uris.map(u => fetch(u, { method: 'HEAD' }).then(r => r.ok).catch(() => false))); },
        readText(uri) { return fetch(uri).then(r => r.text()); },
        saveText(name, mime, text) {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([text], { type: mime }));
            a.download = name; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 4000);
            return ok(name);
        },
        copyBackground(uri) { return ok({ url: uri, name: 'web', size: 0 }); },
        deleteBackground: () => ok(),
        /** No launcher in a browser; localStorage 'bxc.mockLauncher' (JSON) simulates it for UI tests. */
        launcherWallpaper: () => ok(JSON.parse(localStorage.getItem('bxc.mockLauncher') || '{"installed":false,"supported":false,"available":false}')),
        storageInfo: () => ok({ artBytes: 0, bgBytes: 0, cacheBytes: 0, freeBytes: 0 }),
        clearArtCache: () => ok(),
        checkPermissions: () => ok({ media: true, notifications: true, batteryUnrestricted: true, installPackages: false, sdk: 0 }),
        requestPermissions() { return this.checkPermissions(); },
        appInfo: () => ok({ version: '1.1.0-web', versionCode: 0, package: 'web', android: '—', sdk: 0, device: navigator.userAgent.slice(0, 80), author: 'BXC Jaime A. Zegpi B.' }),
        diagnostics() { return this.appInfo().then(i => ({ ...i, permissions: {}, serviceRunning: false, audioDecoders: [], videoDecoders: [], engine: 'web' })); },
        openUrl(url) { window.open(url, '_blank', 'noopener'); return ok(); },
        batterySettings: () => ok(), appSettings: () => ok(),
        downloadUpdate(url, onStatus) { window.open(url, '_blank', 'noopener'); onStatus?.('OPENED'); },
        updateWidgets: () => ok(),
        consumeIntent: () => ok({})
    };
}
