/**
 * Background layer: theme / solid / gradient / image / GIF / video / dynamic.
 * GIF and video are paused (removed from rendering) while the app is hidden,
 * and animated backgrounds are disabled by the ECO profile.
 */
import { settings } from '../core/settings.js';
import { frame } from '../visualizers/engine.js';
import { canvasFit } from '../core/dom.js';

let layer, current = '', raf = 0, videoEl = null;

function cssFilter(bg) {
    return `blur(${bg.blur || 0}px) contrast(${bg.contrast ?? 1}) saturate(${bg.saturation ?? 1})`;
}

function render() {
    const bg = settings.get('background');
    const animatedAllowed = settings.get('perf.bgAnimated');
    const key = JSON.stringify(bg) + animatedAllowed;
    if (key === current) return;
    current = key;
    cancelAnimationFrame(raf); raf = 0;
    if (videoEl) { videoEl.pause(); videoEl.removeAttribute('src'); videoEl.load(); videoEl = null; }
    layer.innerHTML = '';
    layer.style.background = '';
    const common = el => {
        el.style.opacity = bg.opacity ?? 1;
        el.style.filter = cssFilter(bg);
        el.style.transform = `scale(${bg.scale || 1})`;
        el.style.objectPosition = `${bg.posX ?? 50}% ${bg.posY ?? 50}%`;
        return el;
    };
    switch (bg.type) {
        case 'solid':
            layer.style.background = bg.color || '#000';
            break;
        case 'gradient': {
            const d = common(document.createElement('div'));
            d.style.background = `linear-gradient(${bg.angle ?? 160}deg, ${bg.c1}, ${bg.c2})`;
            layer.appendChild(d);
            break;
        }
        case 'image':
        case 'gif': {
            if (!bg.url) break;
            if (bg.type === 'gif' && !animatedAllowed) break;
            const img = common(document.createElement('img'));
            img.src = bg.url;
            img.alt = '';
            img.decoding = 'async';
            layer.appendChild(img);
            break;
        }
        case 'video': {
            if (!bg.url || !animatedAllowed) break;
            videoEl = common(document.createElement('video'));
            videoEl.src = bg.url;
            videoEl.muted = true;
            videoEl.loop = true;
            videoEl.playsInline = true;
            videoEl.playbackRate = bg.speed || 1;
            layer.appendChild(videoEl);
            if (!document.hidden) videoEl.play().catch(() => {});
            break;
        }
        case 'dynamic': {
            if (!animatedAllowed) break;
            const c = common(document.createElement('canvas'));
            layer.appendChild(c);
            startDynamic(c, bg);
            break;
        }
        default: break; // 'theme' → var(--bg)
    }
}

/** Audio-reactive slow background (low cost: 20 fps, tiny drawing). */
function startDynamic(canvas, bg) {
    const ctx = canvas.getContext('2d');
    let last = 0, t = 0;
    const loop = ts => {
        raf = requestAnimationFrame(loop);
        if (document.hidden || ts - last < 50) return;
        last = ts;
        t += 0.004 * (bg.speed || 1) * (1 + frame.energy * 3);
        const { w, h } = canvasFit(canvas, 1);
        const col = getComputedStyle(document.documentElement).getPropertyValue('--viz').trim() || '#fff';
        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = col;
        if (bg.dynamic === 'orbit') {
            for (let i = 0; i < 5; i++) {
                ctx.globalAlpha = 0.05 + frame.bands[i * 10] * 0.15;
                ctx.beginPath();
                ctx.ellipse(w / 2, h / 2, w * (0.2 + i * 0.1), h * (0.08 + i * 0.05), t + i, 0, Math.PI * 2);
                ctx.stroke();
            }
        } else {
            const hor = h * 0.55;
            ctx.globalAlpha = 0.1 + frame.bass * 0.15;
            ctx.beginPath();
            for (let i = 0; i < 14; i++) {
                const z = ((i / 14) + t) % 1, y = hor + (h - hor) * z * z;
                ctx.moveTo(0, y); ctx.lineTo(w, y);
            }
            for (let i = -10; i <= 10; i++) { ctx.moveTo(w / 2 + i * 8, hor); ctx.lineTo(w / 2 + i * w * 0.12, h); }
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);
}

export const background = {
    init() {
        layer = document.getElementById('bg-layer');
        render();
        settings.on('background', render);
        settings.on('perf', render);
        document.addEventListener('visibilitychange', () => {
            if (!videoEl) return;
            if (document.hidden) videoEl.pause(); else videoEl.play().catch(() => {});
        });
    },
    refresh() { current = ''; render(); }
};
