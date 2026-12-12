/**
 * Visualizer engine.
 *  - Single analysis stream from the native PCM tap (or Web Audio in browser)
 *  - Shared render loop (requestAnimationFrame) capped by the performance profile
 *  - Suspends automatically: app hidden, nothing mounted/visible, or silence decayed
 *  - Built-ins and third-party plugins share the same contract:
 *      { id, name, author, version, settings:[...], init(ctx, env), render(ctx, frame, env, state), destroy(state) }
 *    Third-party plugins run inside a sandboxed iframe (see plugins/manager.js).
 */
import { native } from '../native/bridge.js';
import { settings } from '../core/settings.js';
import { bus } from '../core/bus.js';
import { canvasFit } from '../core/dom.js';
import { player } from '../player/player.js';
import { log } from '../core/log.js';

const BANDS = 64, WAVE = 128;
export const frame = {
    bands: new Float32Array(BANDS), wave: new Float32Array(WAVE), rms: 0, peak: 0,
    bass: 0, mid: 0, treble: 0, energy: 0, beat: false, beatAt: 0, t: 0, live: false, sampleRate: 0
};
const registry = new Map();
const handles = new Set();
let streaming = false, rafId = 0, lastFrameAt = 0, lastRender = 0, bassAvg = 0.2;

export const viz = {
    frame,
    register(def) {
        if (!def || !def.id || (typeof def.render !== 'function' && !def.sandbox)) throw new Error('Visualizador inválido');
        registry.set(def.id, def);
        bus.emit('viz:registry');
    },
    unregister(id) { registry.delete(id); bus.emit('viz:registry'); },
    list() { return Array.from(registry.values()); },
    get(id) { return registry.get(id); },
    settingsFor(id) {
        const def = registry.get(id);
        const saved = settings.get('viz.settings')?.[id] || {};
        const out = {};
        for (const s of def?.settings || []) out[s.key] = saved[s.key] ?? s.default;
        return out;
    },
    setSetting(id, key, value) {
        const all = { ...(settings.get('viz.settings') || {}) };
        all[id] = { ...(all[id] || {}), [key]: value };
        settings.set('viz.settings', all);
    },

    /**
     * Mounts a visualizer on a canvas. opts: { id, mini, drawFn, sandboxHost }
     * drawFn(ctx, frame, env) is used for small decorative meters (still real data).
     */
    mount(canvas, opts = {}) {
        const handle = { canvas, ctx: canvas.getContext('2d'), opts, id: opts.id, state: null, visible: true, def: null, iframe: null };
        handle.setViz = id => setViz(handle, id);
        handle.destroy = () => destroy(handle);
        if (!opts.drawFn) setViz(handle, opts.id || settings.get('viz.active'));
        if ('IntersectionObserver' in window) {
            handle.io = new IntersectionObserver(es => { handle.visible = es[0].isIntersecting; update(); });
            handle.io.observe(canvas);
        }
        handles.add(handle);
        update();
        return handle;
    },
    update
};

function env(handle) {
    const cs = getComputedStyle(document.documentElement);
    const { w, h, dpr } = canvasFit(handle.canvas, settings.get('perf.dpr') || 1.5);
    return {
        w, h, dpr, time: performance.now() / 1000,
        color: cs.getPropertyValue('--viz').trim() || '#fff',
        accent: cs.getPropertyValue('--accent').trim() || '#fff',
        dim: cs.getPropertyValue('--fg-3').trim() || 'rgba(255,255,255,.4)',
        bg: cs.getPropertyValue('--bg').trim() || '#000',
        quality: settings.get('profile'),
        settings: handle.def ? viz.settingsFor(handle.def.id) : {},
        playing: player.state.playing
    };
}

function setViz(handle, id) {
    const def = registry.get(id) || registry.get('spectrum');
    if (handle.def && handle.def.destroy) { try { handle.def.destroy(handle.state); } catch { /* ignore */ } }
    if (handle.sandbox) { handle.sandbox.destroy(); handle.sandbox = null; }
    handle.def = def;
    handle.id = def?.id;
    handle.state = null;
    if (!def) return;
    if (def.sandbox) {
        handle.ctx.clearRect(0, 0, handle.canvas.width, handle.canvas.height);
        handle.sandbox = def.createSandbox(handle.canvas, () => env(handle));
        return;
    }
    try { handle.state = def.init ? def.init(handle.ctx, env(handle)) || {} : {}; }
    catch (e) { log.error(`viz ${def.id} init: ${e.message}`); }
}

function destroy(handle) {
    if (handle.def?.destroy) { try { handle.def.destroy(handle.state); } catch { /* ignore */ } }
    if (handle.sandbox) handle.sandbox.destroy();
    handle.io?.disconnect();
    handles.delete(handle);
    update();
}

function onNativeFrame(f) {
    if (!f || !f.b) return;
    const sens = settings.get('viz.sensitivity') || 1;
    for (let i = 0; i < BANDS; i++) frame.bands[i] = Math.min(1, (f.b[i] || 0) / 255 * sens);
    for (let i = 0; i < WAVE; i++) frame.wave[i] = Math.max(-1, Math.min(1, (f.w[i] || 0) / 127 * sens));
    frame.rms = f.r || 0;
    frame.sampleRate = f.sr || frame.sampleRate;
    let b = 0, m = 0, t = 0;
    // 64 log bands 30 Hz–16 kHz: 0–15 ≈ 30–145 Hz, 16–43 ≈ 145 Hz–2.3 kHz, 44–63 ≈ 2.3–16 kHz
    for (let i = 0; i < 16; i++) b += frame.bands[i];
    for (let i = 16; i < 44; i++) m += frame.bands[i];
    for (let i = 44; i < 64; i++) t += frame.bands[i];
    frame.bass = b / 16; frame.mid = m / 28; frame.treble = t / 20;
    frame.energy = (frame.bass * 0.5 + frame.mid * 0.3 + frame.treble * 0.2);
    frame.peak = Math.max(...frame.bands);
    const now = performance.now();
    bassAvg = bassAvg * 0.92 + frame.bass * 0.08;
    frame.beat = frame.bass > bassAvg * 1.25 && frame.bass > 0.35 && now - frame.beatAt > 180;
    if (frame.beat) frame.beatAt = now;
    frame.live = true;
    lastFrameAt = now;
}

function decay() {
    for (let i = 0; i < BANDS; i++) frame.bands[i] *= 0.9;
    for (let i = 0; i < WAVE; i++) frame.wave[i] *= 0.85;
    frame.rms *= 0.9; frame.bass *= 0.9; frame.mid *= 0.9; frame.treble *= 0.9; frame.energy *= 0.9;
    frame.beat = false;
    frame.live = false;
}

function anyVisible() {
    for (const h of handles) if (h.visible && h.canvas.isConnected) return true;
    return false;
}

/** Starts/stops the analysis stream and the render loop as conditions change. */
function update() {
    const want = anyVisible() && !document.hidden;
    const wantStream = want && player.state.playing;
    if (wantStream && !streaming) {
        streaming = true;
        native.vizStart(settings.get('perf.vizFps') || 30, onNativeFrame);
    } else if (!wantStream && streaming) {
        streaming = false;
        native.vizStop().catch(() => {});
    }
    if (want && !rafId) rafId = requestAnimationFrame(loop);
}

function loop(ts) {
    rafId = 0;
    if (!anyVisible() || document.hidden) return;
    const fpsCap = settings.get('perf.fps') || 30;
    if (ts - lastRender >= 1000 / fpsCap - 2) {
        lastRender = ts;
        if (performance.now() - lastFrameAt > 160) decay();
        frame.t = ts / 1000;
        for (const h of handles) {
            if (!h.visible || !h.canvas.isConnected) continue;
            const e = env(h);
            try {
                if (h.opts.drawFn) h.opts.drawFn(h.ctx, frame, e);
                else if (h.sandbox) h.sandbox.frame(frame, e);
                else if (h.def) h.def.render(h.ctx, frame, e, h.state || (h.state = {}));
            } catch (err) {
                log.error(`viz ${h.id}: ${err.message}`);
                if (!h.opts.drawFn && h.id !== 'spectrum') setViz(h, 'spectrum');
            }
        }
    }
    // Keep animating while playing or until silence has fully decayed.
    if (player.state.playing || frame.energy > 0.004 || handles.size && [...handles].some(h => h.def?.alwaysAnimate)) {
        rafId = requestAnimationFrame(loop);
    } else {
        // one last idle frame was drawn; resume on next state change
    }
}

document.addEventListener('visibilitychange', update);
bus.on('player:state', update);
bus.on('settings:perf', () => { if (streaming) { streaming = false; native.vizStop().catch(() => {}); } update(); });
