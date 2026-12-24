/**
 * Persistent settings (localStorage, synchronous so the UI can theme itself
 * before first paint). Subscribe with settings.on(key|'*', fn).
 */
import { bus } from './bus.js';

const KEY = 'bxc.settings.v1';

export const DEFAULTS = {
    onboarded: false,
    theme: 'bxc-minimal',
    themeOverrides: {},
    accent: '',               // '' = the theme's own accent
    customThemes: [],
    font: 'JetBrains Mono',
    fontScale: 1,
    fontWeight: 400,
    tracking: 0.06,
    fx: { scanlines: true, grid: true, glitch: true, vignette: true },
    glow: 1,
    uiOpacity: 1,
    artGrayscale: true,
    background: { type: 'theme', color: '#000000', c1: '#000000', c2: '#151515', angle: 160, url: '', name: '', opacity: 1, blur: 0, contrast: 1, saturation: 1, scale: 1, posX: 50, posY: 50, speed: 1, dynamic: 'grid', launcher: null },
    layout: 'auto',           // auto | compact
    profile: 'balanced',      // eco | balanced | performance | custom
    perf: { fps: 30, vizFps: 30, dpr: 1.5, animations: true, bgAnimated: true, blur: true, waveform: true },
    viz: { active: 'spectrum', settings: {}, sensitivity: 1, latency: 180, showHud: true },
    playback: { fadeIn: 0, fadeOut: 0, crossfade: 0, speed: 1, resume: true, autoVideo: true, replayGain: false },
    audio: { balance: 0, preamp: 0, profile: 'default', profiles: {} },
    library: { excluded: [], skipDuplicates: true, sort: { tracks: 'title' }, autoCategorize: true, minDurationMs: 0, podcastMinMs: 20 * 60000 },
    updates: { auto: true, lastCheck: 0, skipped: '' },
    integration: { deepLinks: true, shareReceive: true, externalControl: true },
    volume: 1
};

function deepMerge(base, over) {
    if (Array.isArray(base) || typeof base !== 'object' || base === null) return over === undefined ? base : over;
    const out = { ...base };
    if (over && typeof over === 'object') {
        for (const k of Object.keys(over)) out[k] = k in base ? deepMerge(base[k], over[k]) : over[k];
    }
    return out;
}

let data;
try { data = deepMerge(DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}')); }
catch { data = deepMerge(DEFAULTS, {}); }

let saveT;
function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(data)), 120);
}

export const settings = {
    get(key) { return key.split('.').reduce((o, k) => (o == null ? o : o[k]), data); },
    set(key, value) {
        const parts = key.split('.');
        let o = data;
        for (let i = 0; i < parts.length - 1; i++) {
            if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {};
            o = o[parts[i]];
        }
        o[parts[parts.length - 1]] = value;
        save();
        bus.emit('settings:' + parts[0], this.get(parts[0]));
        bus.emit('settings:*', { key, value });
    },
    all() { return data; },
    on(key, fn) { return bus.on('settings:' + key, fn); },
    reset() {
        data = deepMerge(DEFAULTS, { onboarded: true });
        save();
        bus.emit('settings:*', { key: '*', value: null });
    },
    export() { return JSON.stringify(data, null, 2); },
    import(json) {
        const parsed = JSON.parse(json);
        if (typeof parsed !== 'object' || !parsed) throw new Error('Formato inválido');
        data = deepMerge(DEFAULTS, parsed);
        save();
        bus.emit('settings:*', { key: '*', value: null });
    }
};
