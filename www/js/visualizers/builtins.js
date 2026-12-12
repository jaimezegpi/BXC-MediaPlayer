/**
 * The 15 built-in BXC visualizers. All of them are driven by the real
 * analysis frame (FFT bands + waveform + RMS) — no random animation stands in
 * for audio. Randomness is only used for particle spawn positions.
 */
import { viz } from './engine.js';

const TAU = Math.PI * 2;
const A = 'BXC Jaime A. Zegpi B.';
const glow = (ctx, color, blur) => { ctx.shadowColor = color; ctx.shadowBlur = blur; };
const noGlow = ctx => { ctx.shadowBlur = 0; };
const clearBg = (ctx, e, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = e.bg || '#000';
    ctx.fillRect(0, 0, e.w, e.h);
    ctx.globalAlpha = 1;
};
const S = (key, label, min, max, step, def) => ({ key, label, type: 'range', min, max, step, default: def });
const B = (key, label, def) => ({ key, label, type: 'bool', default: def });

/** Maps 64 log bands onto n columns (max-pooling). */
function resample(bands, n) {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const a = Math.floor(i * bands.length / n), z = Math.max(a + 1, Math.floor((i + 1) * bands.length / n));
        let m = 0;
        for (let k = a; k < z; k++) if (bands[k] > m) m = bands[k];
        out[i] = m;
    }
    return out;
}

const list = [
    // 1 ─ Spectrum Analyzer
    {
        id: 'spectrum', name: 'Spectrum Analyzer', desc: 'Barras FFT con picos retenidos',
        settings: [S('bars', 'Barras', 16, 64, 1, 48), S('gap', 'Separación', 0, 6, 1, 2), B('peaks', 'Picos', true), B('mirror', 'Reflejo', true)],
        init: () => ({ peaks: new Float32Array(64), pv: new Float32Array(64) }),
        render(ctx, f, e, st) {
            clearBg(ctx, e);
            const n = e.settings.bars | 0, v = resample(f.bands, n), gap = e.settings.gap * e.dpr;
            const bw = (e.w - gap * (n - 1)) / n, base = e.settings.mirror ? e.h * 0.78 : e.h;
            ctx.fillStyle = e.color;
            glow(ctx, e.color, 10 * e.dpr);
            for (let i = 0; i < n; i++) {
                const hgt = Math.max(1, v[i] * base * 0.95), x = i * (bw + gap);
                ctx.fillRect(x, base - hgt, bw, hgt);
                if (e.settings.peaks) {
                    if (v[i] > st.peaks[i]) { st.peaks[i] = v[i]; st.pv[i] = 0; } else { st.pv[i] += 0.0009; st.peaks[i] = Math.max(0, st.peaks[i] - st.pv[i]); }
                    ctx.fillRect(x, base - st.peaks[i] * base * 0.95 - 3 * e.dpr, bw, 2 * e.dpr);
                }
            }
            noGlow(ctx);
            if (e.settings.mirror) {
                ctx.globalAlpha = 0.18;
                for (let i = 0; i < n; i++) ctx.fillRect(i * (bw + gap), base + 2 * e.dpr, bw, v[i] * (e.h - base) * 0.9);
                ctx.globalAlpha = 1;
            }
        }
    },
    // 2 ─ Waveform Oscilloscope
    {
        id: 'oscilloscope', name: 'Waveform Oscilloscope', desc: 'Forma de onda en tiempo real sobre retícula',
        settings: [S('thickness', 'Grosor', 1, 6, 0.5, 2), S('gain', 'Ganancia', 0.5, 4, 0.1, 1.6), B('grid', 'Retícula', true)],
        render(ctx, f, e) {
            clearBg(ctx, e);
            if (e.settings.grid) {
                ctx.strokeStyle = e.dim; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
                ctx.beginPath();
                for (let x = 0; x <= 10; x++) { ctx.moveTo(x * e.w / 10, 0); ctx.lineTo(x * e.w / 10, e.h); }
                for (let y = 0; y <= 6; y++) { ctx.moveTo(0, y * e.h / 6); ctx.lineTo(e.w, y * e.h / 6); }
                ctx.stroke(); ctx.globalAlpha = 1;
            }
            ctx.strokeStyle = e.color; ctx.lineWidth = e.settings.thickness * e.dpr;
            glow(ctx, e.color, 12 * e.dpr);
            ctx.beginPath();
            const n = f.wave.length;
            for (let i = 0; i < n; i++) {
                const x = i / (n - 1) * e.w, y = e.h / 2 + f.wave[i] * e.h * 0.45 * e.settings.gain;
                i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
            }
            ctx.stroke(); noGlow(ctx);
        }
    },
    // 3 ─ Circular Spectrum
    {
        id: 'circular', name: 'Circular Spectrum', desc: 'Espectro radial alrededor de un núcleo',
        settings: [S('radius', 'Radio', 0.15, 0.45, 0.01, 0.26), S('length', 'Largo', 0.1, 0.6, 0.01, 0.32), B('rotate', 'Rotación', true)],
        init: () => ({ rot: 0 }),
        render(ctx, f, e, st) {
            clearBg(ctx, e);
            const cx = e.w / 2, cy = e.h / 2, m = Math.min(e.w, e.h), r = m * e.settings.radius * (1 + f.bass * 0.08);
            if (e.settings.rotate) st.rot += 0.002 + f.energy * 0.01;
            ctx.strokeStyle = e.color; ctx.lineWidth = Math.max(1, 2 * e.dpr);
            glow(ctx, e.color, 8 * e.dpr);
            ctx.beginPath();
            const n = 128;
            for (let i = 0; i < n; i++) {
                const v = f.bands[Math.floor((i < n / 2 ? i : n - i - 1) / (n / 2) * 63)];
                const a = st.rot + i / n * TAU, len = 2 * e.dpr + v * m * e.settings.length;
                ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
                ctx.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len));
            }
            ctx.stroke();
            ctx.beginPath(); ctx.arc(cx, cy, r * 0.92, 0, TAU); ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1;
            noGlow(ctx);
        }
    },
    // 4 ─ Radial Wave
    {
        id: 'radialwave', name: 'Radial Wave', desc: 'Forma de onda cerrada en anillo',
        settings: [S('amp', 'Amplitud', 0.1, 1, 0.05, 0.45), S('layers', 'Capas', 1, 4, 1, 3)],
        render(ctx, f, e) {
            clearBg(ctx, e, 0.35);
            const cx = e.w / 2, cy = e.h / 2, m = Math.min(e.w, e.h), base = m * 0.25;
            ctx.strokeStyle = e.color; glow(ctx, e.color, 10 * e.dpr);
            for (let L = 0; L < e.settings.layers; L++) {
                ctx.lineWidth = (2 - L * 0.4) * e.dpr; ctx.globalAlpha = 1 - L * 0.25;
                ctx.beginPath();
                const n = f.wave.length;
                for (let i = 0; i <= n; i++) {
                    const k = i % n, a = i / n * TAU + L * 0.3;
                    const rr = base * (1 + L * 0.18) + f.wave[k] * m * 0.2 * e.settings.amp * (1 + f.bass);
                    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
                    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
                }
                ctx.stroke();
            }
            ctx.globalAlpha = 1; noGlow(ctx);
        }
    },
    // 5 ─ Minimal Bars
    {
        id: 'minimalbars', name: 'Minimal Bars', desc: 'Líneas finas centradas y simétricas',
        settings: [S('bars', 'Barras', 8, 48, 1, 24), S('width', 'Grosor', 1, 6, 1, 2)],
        render(ctx, f, e) {
            clearBg(ctx, e);
            const n = e.settings.bars | 0, v = resample(f.bands.subarray(0, 48), n), step = e.w / (n + 1);
            ctx.strokeStyle = e.color; ctx.lineWidth = e.settings.width * e.dpr; ctx.lineCap = 'square';
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
                const x = step * (i + 1), hh = Math.max(2 * e.dpr, v[i] * e.h * 0.42);
                ctx.moveTo(x, e.h / 2 - hh); ctx.lineTo(x, e.h / 2 + hh);
            }
            ctx.stroke();
        }
    },
    // 6 ─ Particle Visualizer
    {
        id: 'particles', name: 'Particle Visualizer', desc: 'Partículas emitidas por la energía y los golpes',
        settings: [S('max', 'Máx. partículas', 100, 1200, 50, 500), S('speed', 'Velocidad', 0.3, 3, 0.1, 1)],
        init: () => ({ p: [] }),
        render(ctx, f, e, st) {
            clearBg(ctx, e, 0.22);
            const cx = e.w / 2, cy = e.h / 2, sp = e.settings.speed * e.dpr;
            const spawn = Math.floor(f.energy * 14 + (f.beat ? 60 : 0));
            for (let i = 0; i < spawn && st.p.length < e.settings.max; i++) {
                const a = Math.random() * TAU, band = f.bands[(Math.random() * 64) | 0];
                st.p.push({ x: cx, y: cy, vx: Math.cos(a) * (1 + band * 6) * sp, vy: Math.sin(a) * (1 + band * 6) * sp, life: 1, s: 1 + band * 3 });
            }
            ctx.fillStyle = e.color;
            const boost = 1 + f.bass * 1.5;
            st.p = st.p.filter(q => {
                q.x += q.vx * boost; q.y += q.vy * boost; q.life -= 0.012;
                if (q.life <= 0 || q.x < 0 || q.y < 0 || q.x > e.w || q.y > e.h) return false;
                ctx.globalAlpha = q.life;
                ctx.fillRect(q.x, q.y, q.s * e.dpr, q.s * e.dpr);
                return true;
            });
            ctx.globalAlpha = 1;
            ctx.strokeStyle = e.color; ctx.beginPath(); ctx.arc(cx, cy, (10 + f.bass * 40) * e.dpr, 0, TAU); ctx.stroke();
        }
    },
    // 7 ─ Matrix Visualizer
    {
        id: 'matrix', name: 'Matrix Visualizer', desc: 'Lluvia de glifos modulada por frecuencia',
        settings: [S('size', 'Tamaño', 8, 24, 1, 14)],
        init: () => ({ drops: [], cols: 0 }),
        render(ctx, f, e, st) {
            const fs = e.settings.size * e.dpr, cols = Math.ceil(e.w / fs);
            if (st.cols !== cols) { st.cols = cols; st.drops = Array.from({ length: cols }, () => Math.random() * e.h / fs); }
            clearBg(ctx, e, 0.12);
            ctx.font = `${fs}px monospace`;
            ctx.fillStyle = e.color;
            const chars = '01ABCDEFXZ$#*+=<>/\\|ﾊﾐﾋｰｳｼﾅﾓﾆｻﾜﾂｵﾘｱﾎﾃﾏｹﾒｴｶｷﾑﾕﾗｾﾈｽﾀﾇﾍ';
            for (let i = 0; i < cols; i++) {
                const v = f.bands[Math.floor(i / cols * 63)];
                ctx.globalAlpha = 0.25 + v * 0.75;
                const ch = chars[(Math.floor(f.t * 20 + i * 7 + st.drops[i]) % chars.length)];
                ctx.fillText(ch, i * fs, st.drops[i] * fs);
                st.drops[i] += 0.2 + v * 1.6;
                if (st.drops[i] * fs > e.h && Math.random() > 0.95 - v * 0.3) st.drops[i] = 0;
            }
            ctx.globalAlpha = 1;
        }
    },
    // 8 ─ Retro CRT
    {
        id: 'retrocrt', name: 'Retro CRT', desc: 'Osciloscopio de fósforo con persistencia y scanlines',
        settings: [S('persist', 'Persistencia', 0.05, 0.6, 0.01, 0.18), S('gain', 'Ganancia', 0.5, 3, 0.1, 1.4)],
        alwaysAnimate: false,
        render(ctx, f, e) {
            clearBg(ctx, e, e.settings.persist);
            ctx.strokeStyle = e.color; ctx.lineWidth = 2.2 * e.dpr; glow(ctx, e.color, 16 * e.dpr);
            ctx.beginPath();
            const n = f.wave.length;
            for (let i = 0; i < n; i++) {
                const x = e.w * 0.06 + i / (n - 1) * e.w * 0.88;
                const y = e.h / 2 + f.wave[i] * e.h * 0.38 * e.settings.gain;
                i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
            }
            ctx.stroke(); noGlow(ctx);
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            for (let y = 0; y < e.h; y += 3 * e.dpr) ctx.fillRect(0, y, e.w, e.dpr);
            const g = ctx.createRadialGradient(e.w / 2, e.h / 2, Math.min(e.w, e.h) * 0.3, e.w / 2, e.h / 2, Math.max(e.w, e.h) * 0.7);
            g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.6)');
            ctx.fillStyle = g; ctx.fillRect(0, 0, e.w, e.h);
        }
    },
    // 9 ─ Geometric HUD
    {
        id: 'geohud', name: 'Geometric HUD', desc: 'Polígonos, anillos de medición y lecturas',
        settings: [S('sides', 'Lados', 3, 8, 1, 6), B('readout', 'Lecturas', true)],
        init: () => ({ rot: 0 }),
        render(ctx, f, e, st) {
            clearBg(ctx, e);
            const cx = e.w / 2, cy = e.h / 2, m = Math.min(e.w, e.h);
            st.rot += 0.003 + f.mid * 0.02;
            ctx.strokeStyle = e.color; ctx.lineWidth = 1.2 * e.dpr;
            const ring = (r, ticks, len, a0) => {
                ctx.beginPath();
                for (let i = 0; i < ticks; i++) {
                    const a = a0 + i / ticks * TAU, v = f.bands[i % 64];
                    ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
                    ctx.lineTo(cx + Math.cos(a) * (r + len * (0.3 + v)), cy + Math.sin(a) * (r + len * (0.3 + v)));
                }
                ctx.stroke();
            };
            ring(m * 0.36, 96, m * 0.05, -st.rot * 0.5);
            ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(cx, cy, m * 0.34, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
            const poly = (r, sides, a0) => {
                ctx.beginPath();
                for (let i = 0; i <= sides; i++) { const a = a0 + i / sides * TAU; i ? ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
                ctx.stroke();
            };
            glow(ctx, e.color, 10 * e.dpr);
            poly(m * (0.16 + f.bass * 0.1), e.settings.sides | 0, st.rot);
            poly(m * (0.22 + f.mid * 0.06), e.settings.sides | 0, -st.rot * 1.3);
            noGlow(ctx);
            ctx.beginPath(); ctx.moveTo(cx - m * 0.45, cy); ctx.lineTo(cx - m * 0.3, cy); ctx.moveTo(cx + m * 0.3, cy); ctx.lineTo(cx + m * 0.45, cy); ctx.stroke();
            if (e.settings.readout) {
                ctx.fillStyle = e.color; ctx.font = `${11 * e.dpr}px monospace`;
                ctx.fillText(`RMS ${f.rms.toFixed(3)}`, 14 * e.dpr, 22 * e.dpr);
                ctx.fillText(`LOW ${(f.bass * 100).toFixed(0).padStart(3, '0')}  MID ${(f.mid * 100).toFixed(0).padStart(3, '0')}  HI ${(f.treble * 100).toFixed(0).padStart(3, '0')}`, 14 * e.dpr, 40 * e.dpr);
                if (f.beat) ctx.fillText('▮ BEAT', e.w - 80 * e.dpr, 22 * e.dpr);
            }
        }
    },
    // 10 ─ Frequency Rings
    {
        id: 'rings', name: 'Frequency Rings', desc: 'Anillos concéntricos por rango de frecuencia',
        settings: [S('rings', 'Anillos', 4, 16, 1, 10)],
        render(ctx, f, e) {
            clearBg(ctx, e);
            const cx = e.w / 2, cy = e.h / 2, m = Math.min(e.w, e.h), n = e.settings.rings | 0, v = resample(f.bands, n);
            ctx.strokeStyle = e.color;
            for (let i = 0; i < n; i++) {
                ctx.globalAlpha = 0.15 + v[i] * 0.85;
                ctx.lineWidth = (1 + v[i] * 4) * e.dpr;
                ctx.beginPath(); ctx.arc(cx, cy, (i + 1) / n * m * 0.46 * (0.92 + v[i] * 0.12), 0, TAU); ctx.stroke();
            }
            ctx.globalAlpha = 1;
        }
    },
    // 11 ─ Audio Tunnel
    {
        id: 'tunnel', name: 'Audio Tunnel', desc: 'Túnel en perspectiva impulsado por graves',
        settings: [S('speed', 'Velocidad', 0.3, 3, 0.1, 1), S('depth', 'Profundidad', 6, 30, 1, 16)],
        init: () => ({ z: 0 }),
        render(ctx, f, e, st) {
            clearBg(ctx, e);
            const cx = e.w / 2, cy = e.h / 2, n = e.settings.depth | 0;
            st.z = (st.z + (0.004 + f.bass * 0.03) * e.settings.speed) % (1 / n);
            ctx.strokeStyle = e.color;
            for (let i = 0; i < n; i++) {
                const d = (i / n + st.z) % 1, s = Math.pow(d, 2.2), v = f.bands[Math.floor(i / n * 63)];
                const w = e.w * s * (1 + v * 0.15), hh = e.h * s * (1 + v * 0.15);
                ctx.globalAlpha = Math.min(1, s * 1.6);
                ctx.lineWidth = (0.6 + s * 2.4) * e.dpr;
                ctx.strokeRect(cx - w / 2, cy - hh / 2, w, hh);
            }
            ctx.globalAlpha = 0.35; ctx.beginPath();
            ctx.moveTo(0, 0); ctx.lineTo(cx, cy); ctx.moveTo(e.w, 0); ctx.lineTo(cx, cy); ctx.moveTo(0, e.h); ctx.lineTo(cx, cy); ctx.moveTo(e.w, e.h); ctx.lineTo(cx, cy);
            ctx.stroke(); ctx.globalAlpha = 1;
        }
    },
    // 12 ─ Monochrome Glitch
    {
        id: 'glitch', name: 'Monochrome Glitch', desc: 'Onda con cortes y desplazamientos en cada golpe',
        settings: [S('amount', 'Intensidad', 0, 1, 0.05, 0.6)],
        init: () => ({ shift: 0 }),
        render(ctx, f, e, st) {
            clearBg(ctx, e);
            if (f.beat) st.shift = 1;
            st.shift *= 0.85;
            const slices = 12, sh = e.h / slices, amt = e.settings.amount;
            ctx.strokeStyle = e.color; ctx.lineWidth = 2 * e.dpr;
            for (let s = 0; s < slices; s++) {
                const off = Math.sin(s * 12.9 + f.t * 30) * st.shift * amt * e.w * 0.08 * f.bands[s * 5 % 64];
                ctx.save(); ctx.beginPath(); ctx.rect(0, s * sh, e.w, sh); ctx.clip();
                ctx.beginPath();
                for (let i = 0; i < f.wave.length; i++) {
                    const x = i / (f.wave.length - 1) * e.w + off, y = e.h / 2 + f.wave[i] * e.h * 0.4;
                    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
                }
                ctx.stroke(); ctx.restore();
            }
            ctx.fillStyle = e.color;
            const blocks = Math.floor(f.treble * 20 * amt);
            for (let i = 0; i < blocks; i++) {
                const bx = ((i * 97 + f.t * 400) % e.w), by = ((i * 53 + f.t * 220) % e.h);
                ctx.globalAlpha = 0.25; ctx.fillRect(bx, by, 30 * e.dpr * f.treble, 3 * e.dpr);
            }
            ctx.globalAlpha = 1;
        }
    },
    // 13 ─ Liquid Wave
    {
        id: 'liquid', name: 'Liquid Wave', desc: 'Ondas suaves superpuestas a partir del espectro',
        settings: [S('layers', 'Capas', 1, 5, 1, 3), S('smooth', 'Suavidad', 4, 24, 1, 12)],
        render(ctx, f, e) {
            clearBg(ctx, e);
            const L = e.settings.layers | 0, pts = e.settings.smooth | 0;
            for (let l = 0; l < L; l++) {
                const v = resample(f.bands.subarray(l * 6, 64 - l * 4), pts);
                ctx.beginPath();
                ctx.moveTo(0, e.h);
                let px = 0, py = e.h * 0.85;
                ctx.lineTo(px, py);
                for (let i = 0; i < pts; i++) {
                    const x = (i + 1) / pts * e.w, y = e.h * (0.85 - v[i] * (0.6 - l * 0.08)) + Math.sin(f.t * (1 + l) + i) * 4 * e.dpr;
                    ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
                    px = x; py = y;
                }
                ctx.lineTo(e.w, py); ctx.lineTo(e.w, e.h); ctx.closePath();
                ctx.globalAlpha = 0.12 + 0.18 * (L - l) / L;
                ctx.fillStyle = e.color; ctx.fill();
                ctx.globalAlpha = 0.8; ctx.strokeStyle = e.color; ctx.lineWidth = e.dpr; ctx.stroke();
            }
            ctx.globalAlpha = 1;
        }
    },
    // 14 ─ Dot Spectrum
    {
        id: 'dots', name: 'Dot Spectrum', desc: 'Matriz de LEDs por banda',
        settings: [S('cols', 'Columnas', 16, 64, 1, 32), S('rows', 'Filas', 8, 32, 1, 18)],
        render(ctx, f, e) {
            clearBg(ctx, e);
            const c = e.settings.cols | 0, r = e.settings.rows | 0, v = resample(f.bands, c);
            const cw = e.w / c, rh = e.h / r, rad = Math.max(1, Math.min(cw, rh) * 0.28);
            for (let i = 0; i < c; i++) {
                const lit = Math.round(v[i] * r);
                for (let j = 0; j < r; j++) {
                    const on = j < lit;
                    ctx.globalAlpha = on ? 1 : 0.1;
                    ctx.fillStyle = on ? e.color : e.dim;
                    ctx.beginPath(); ctx.arc(i * cw + cw / 2, e.h - (j * rh + rh / 2), rad, 0, TAU); ctx.fill();
                }
            }
            ctx.globalAlpha = 1;
        }
    },
    // 15 ─ Sci-Fi Grid
    {
        id: 'scifigrid', name: 'Sci-Fi Grid', desc: 'Terreno en perspectiva con historial del espectro',
        settings: [S('rows', 'Historial', 12, 48, 1, 28), S('height', 'Altura', 0.1, 0.8, 0.05, 0.4)],
        init: () => ({ hist: [] }),
        render(ctx, f, e, st) {
            clearBg(ctx, e);
            const rows = e.settings.rows | 0, cols = 32;
            st.hist.unshift(resample(f.bands, cols));
            if (st.hist.length > rows) st.hist.length = rows;
            const hor = e.h * 0.28, cx = e.w / 2;
            ctx.strokeStyle = e.color; ctx.lineWidth = e.dpr;
            for (let r = st.hist.length - 1; r >= 0; r--) {
                const z = 1 - r / rows, y0 = hor + (e.h - hor) * Math.pow(z, 2.2), scale = 0.15 + z * 1.1;
                ctx.globalAlpha = Math.max(0.05, z);
                ctx.beginPath();
                for (let c = 0; c < cols; c++) {
                    const x = cx + (c / (cols - 1) - 0.5) * e.w * scale, y = y0 - st.hist[r][c] * e.h * e.settings.height * z;
                    c ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
                }
                ctx.stroke();
            }
            ctx.globalAlpha = 0.3; ctx.beginPath();
            for (let c = 0; c <= 16; c++) { const x = cx + (c / 16 - 0.5) * e.w * 1.25; ctx.moveTo(cx + (c / 16 - 0.5) * e.w * 0.15, hor); ctx.lineTo(x, e.h); }
            ctx.stroke();
            ctx.globalAlpha = 1;
            glow(ctx, e.color, 20 * e.dpr);
            ctx.beginPath(); ctx.arc(cx, hor, (24 + f.bass * 30) * e.dpr, Math.PI, 0); ctx.stroke(); noGlow(ctx);
        }
    }
];

export function registerBuiltins() {
    for (const v of list) viz.register({ author: A, version: '1.0.0', builtin: true, ...v });
}
