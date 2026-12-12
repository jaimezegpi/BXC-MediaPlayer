/**
 * Player controller (JS side). Mirrors the native queue/state, sends commands,
 * records history/play counts and exposes helpers used by every view.
 * The audio itself is played by the native PlaybackService.
 */
import { native } from '../native/bridge.js';
import { bus } from '../core/bus.js';
import { library } from '../library/library.js';
import { settings } from '../core/settings.js';
import { log } from '../core/log.js';

const state = {
    ready: false, playing: false, index: -1, count: 0, position: 0, duration: 0,
    shuffle: false, repeat: 0, speed: 1, volume: 1, mediaId: '', format: null,
    sleepAt: 0, sleepEndOfTrack: false, queueVersion: -1, hasVideo: false, at: Date.now()
};
let queue = [];
let lastCounted = '';
let lastMediaId = '';
let mutedFrom = 0;
let lastTrackEmitted = '';

export function toItem(t) {
    return {
        id: t.id, uri: t.uri, title: t.title || t.name, artist: t.artist || '', album: t.album || '',
        genre: t.genre || '', artPath: t.artPath || '', kind: t.kind || 'audio', name: t.name || ''
    };
}

async function syncQueue() {
    try {
        const r = await native.getQueue();
        queue = r.items || [];
        Object.assign(state, r.state || {}, { at: Date.now() });
        bus.emit('player:queue', queue);
        if (state.mediaId !== lastTrackEmitted) { lastTrackEmitted = state.mediaId; bus.emit('player:track', player.current()); }
        bus.emit('player:state', state);
    } catch (e) { log.warn('getQueue: ' + e); }
}

function onEvent(ev) {
    if (!ev || !ev.type) return;
    if (ev.type === 'ready') { state.ready = true; return; }
    if (ev.type === 'state') {
        const qv = state.queueVersion;
        Object.assign(state, ev, { at: Date.now() });
        if (ev.queueVersion !== undefined && ev.queueVersion !== qv) syncQueue();
        if (state.mediaId !== lastMediaId) {
            lastMediaId = state.mediaId;
            const t = player.current();
            if (t) { lastTrackEmitted = state.mediaId; bus.emit('player:track', t); }
            if (t && t.kind === 'video' && state.playing && settings.get('playback.autoVideo') && !document.hidden) {
                native.openVideo().catch(() => {});
            }
        }
        if (state.playing && state.mediaId && lastCounted !== state.mediaId) {
            lastCounted = state.mediaId;
            library.markPlayed(state.mediaId).catch(() => {});
        }
        bus.emit('player:state', state);
        return;
    }
    if (ev.type === 'error') {
        const t = library.get(ev.mediaId);
        const name = t ? t.title : 'archivo';
        log.error(`Reproducción: ${name} — ${ev.code || ''} ${ev.message || ''}`);
        bus.emit('toast', { text: `No se pudo reproducir “${name}”: formato no compatible o archivo inaccesible`, error: true });
        if (t) library.update(t.id, { playError: ev.code || 'ERROR' }).catch(() => {});
        return;
    }
    if (ev.type === 'intent') bus.emit('intent', ev);
}

export const player = {
    state,
    get queue() { return queue; },

    async init() {
        native.events(onEvent, e => log.error('events: ' + e));
        await syncQueue();
        const pb = settings.get('playback');
        native.setFades(pb.fadeIn, pb.fadeOut, pb.crossfade).catch(() => {});
        const au = settings.get('audio');
        native.setBalance(au.balance).catch(() => {});
        native.setPreamp(au.preamp).catch(() => {});
        native.vizLatency(settings.get('viz.latency')).catch(() => {});
    },

    current() {
        const item = queue[state.index];
        if (!item) return null;
        return library.get(item.id) || { ...item, durationMs: state.duration };
    },
    /** Interpolated position in ms. */
    position() {
        if (!state.playing) return state.position;
        return Math.min(state.duration || Infinity, state.position + (Date.now() - state.at) * (state.speed || 1));
    },

    async playList(tracks, start = 0, { shuffle = null } = {}) {
        const list = tracks.filter(t => t && t.uri && !t.missing);
        if (!list.length) { bus.emit('toast', { text: 'No hay elementos reproducibles' }); return; }
        if (shuffle !== null) await native.setShuffle(shuffle);
        const startTrack = tracks[start];
        const idx = Math.max(0, list.indexOf(startTrack));
        await native.setQueue(list.map(toItem), shuffle ? Math.floor(Math.random() * list.length) : idx, 0, true);
    },
    playTrack(t, context) {
        if (context && context.length) return this.playList(context, context.indexOf(t));
        return this.playList([t], 0);
    },
    async enqueue(tracks, next = false) {
        const items = tracks.filter(t => t && t.uri).map(toItem);
        if (!items.length) return;
        if (!queue.length) return native.setQueue(items, 0, 0, false);
        await native.addItems(items, next ? state.index + 1 : -1);
        bus.emit('toast', { text: next ? `${items.length} a continuación` : `${items.length} agregados a la cola` });
    },
    toggle: () => native.toggle(),
    play: () => native.play(),
    pause: () => native.pause(),
    stop: () => native.stop(),
    next: () => native.next(),
    prev: () => native.previous(),
    seek(ms) { state.position = ms; state.at = Date.now(); return native.seek(Math.round(ms)); },
    skipTo: i => native.skipTo(i, 0),
    setShuffle: v => native.setShuffle(v),
    toggleShuffle() { return native.setShuffle(!state.shuffle); },
    cycleRepeat() { return native.setRepeat((state.repeat + 1) % 3); }, // 0 off → 2? order: off, one, all
    setVolume(v) { settings.set('volume', v); return native.setVolume(v); },
    toggleMute() {
        if (state.volume > 0) { mutedFrom = state.volume; return this.setVolume(0); }
        return this.setVolume(mutedFrom || 1);
    },
    setSpeed(s) { settings.set('playback.speed', s); return native.setSpeed(s); },
    move: (from, to) => native.moveItem(from, to),
    removeAt: i => native.removeItem(i),
    clearQueue: () => native.setQueue([], 0, 0, false),
    sleep(ms, endOfTrack = false) { return native.setSleep(ms || 0, endOfTrack); },
    openVideo: () => native.openVideo()
};
