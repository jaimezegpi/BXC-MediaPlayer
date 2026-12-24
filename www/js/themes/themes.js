/**
 * Theme system: 8 built-in BXC themes + user themes (persisted).
 * A theme is a set of CSS custom properties plus effect flags.
 */
import { settings } from '../core/settings.js';
import { bus } from '../core/bus.js';
import { uid } from '../core/dom.js';

const base = {
    '--bg': '#000000', '--bg-2': '#050505', '--fg': '#f2f2f2', '--fg-2': 'rgba(242,242,242,.64)', '--fg-3': 'rgba(242,242,242,.38)',
    '--line': 'rgba(255,255,255,.16)', '--line-2': 'rgba(255,255,255,.30)', '--line-strong': 'rgba(255,255,255,.85)',
    '--accent': '#ffffff', '--accent-ink': '#000000', '--viz': '#ffffff', '--indicator': '#ffffff',
    '--glow-color': 'rgba(255,255,255,.45)', '--panel': 'rgba(255,255,255,.025)', '--panel-2': 'rgba(255,255,255,.05)'
};

function tint(hex, a) {
    const n = parseInt(hex.replace('#', ''), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function mono(fg, bg, accent, extra = {}) {
    return {
        ...base, '--bg': bg, '--bg-2': bg, '--fg': fg, '--fg-2': tint(fg, .64), '--fg-3': tint(fg, .38),
        '--line': tint(fg, .16), '--line-2': tint(fg, .30), '--line-strong': tint(fg, .85),
        '--accent': accent, '--viz': accent, '--indicator': accent, '--glow-color': tint(accent, .5),
        '--panel': tint(fg, .025), '--panel-2': tint(fg, .05), ...extra
    };
}

export const BUILTIN_THEMES = [
    { id: 'bxc-minimal', name: 'BXC Minimal', vars: { ...base, '--glow-color': 'rgba(255,255,255,.35)' }, fx: { scanlines: true, grid: true, glitch: true, vignette: true }, glow: 0.8 },
    { id: 'bxc-monochrome', name: 'BXC Monochrome', vars: mono('#ffffff', '#000000', '#ffffff', { '--fg-2': 'rgba(255,255,255,.78)', '--line': 'rgba(255,255,255,.28)' }), fx: { scanlines: false, grid: false, glitch: false, vignette: false }, glow: 1.3 },
    { id: 'bxc-cyber', name: 'BXC Cyber', vars: mono('#d8f6ff', '#02060a', '#35e8ff'), fx: { scanlines: true, grid: true, glitch: true, vignette: true }, glow: 1.2 },
    { id: 'bxc-terminal', name: 'BXC Terminal', vars: mono('#9dffb8', '#000804', '#39ff88'), fx: { scanlines: true, grid: false, glitch: false, vignette: true }, glow: 1.1 },
    { id: 'bxc-ghost', name: 'BXC Ghost', vars: mono('#a9aeb6', '#0b0c0e', '#d7dbe2', { '--fg-3': 'rgba(169,174,182,.30)' }), fx: { scanlines: false, grid: true, glitch: false, vignette: true }, glow: 0.4 },
    { id: 'bxc-neon', name: 'BXC Neon', vars: mono('#ffe8fb', '#07000a', '#ff3df2', { '--viz': '#3df2ff', '--indicator': '#3df2ff' }), fx: { scanlines: true, grid: true, glitch: true, vignette: true }, glow: 1.6 },
    { id: 'bxc-industrial', name: 'BXC Industrial', vars: mono('#e9e4da', '#111110', '#ffb000', { '--accent-ink': '#000' }), fx: { scanlines: false, grid: true, glitch: false, vignette: false }, glow: 0.5 },
    { id: 'bxc-crt', name: 'BXC CRT', vars: mono('#ffcf7a', '#0a0600', '#ffb347'), fx: { scanlines: true, grid: false, glitch: true, vignette: true, crt: true }, glow: 1.5 }
];

/** Accent presets offered in Settings. */
export const ACCENTS = ['#ffffff', '#35e8ff', '#4c8bf5', '#9d7bff', '#ff3df2', '#ff4d5e', '#ff8a3d', '#ffc83d', '#39ff88', '#a8d5a2'];

const ACCENT_KEYS = ['--accent', '--accent-ink', '--viz', '--indicator', '--glow-color'];

/** Every variable that follows the accent colour (ink = readable text over it). */
export function accentVars(hex) {
    const n = parseInt(hex.slice(1), 16);
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    return { '--accent': hex, '--accent-ink': lum > 0.179 ? '#000000' : '#ffffff', '--viz': hex, '--indicator': hex, '--glow-color': tint(hex, .5) };
}

export const FONTS = ['JetBrains Mono', 'IBM Plex Mono', 'Space Mono', 'Share Tech Mono', 'monospace'];

export const themes = {
    all() { return [...BUILTIN_THEMES, ...(settings.get('customThemes') || [])]; },
    get(id) { return this.all().find(t => t.id === id) || BUILTIN_THEMES[0]; },
    current() { return this.get(settings.get('theme')); },

    apply() {
        const t = this.current();
        const root = document.documentElement;
        const accent = settings.get('accent');
        const vars = { ...t.vars, ...(accent ? accentVars(accent) : {}), ...(settings.get('themeOverrides') || {}) };
        for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
        const font = settings.get('font');
        root.style.setProperty('--font', `'${font}', 'JetBrains Mono', ui-monospace, monospace`);
        root.style.setProperty('--font-scale', settings.get('fontScale'));
        root.style.setProperty('--font-weight', settings.get('fontWeight'));
        root.style.setProperty('--tracking', settings.get('tracking') + 'em');
        root.style.setProperty('--glow-strength', settings.get('glow'));
        root.style.setProperty('--ui-opacity', settings.get('uiOpacity'));
        root.style.setProperty('--art-gray', settings.get('artGrayscale') ? 1 : 0);
        const fx = { ...(t.fx || {}), ...(settings.get('fx') || {}) };
        const b = document.body.classList;
        b.toggle('fx-scanlines', !!fx.scanlines);
        b.toggle('fx-grid', !!fx.grid);
        b.toggle('fx-glitch', !!fx.glitch);
        b.toggle('fx-vignette', !!fx.vignette);
        b.toggle('fx-crt', !!t.fx?.crt);
        b.toggle('layout-compact', settings.get('layout') === 'compact');
        document.querySelector('meta[name=theme-color]')?.setAttribute('content', vars['--bg'] || '#000');
        bus.emit('theme:applied', t);
    },

    /** Accent colour applied over any theme ('' = the theme's own). */
    setAccent(hex) {
        const ov = { ...(settings.get('themeOverrides') || {}) };
        for (const k of ACCENT_KEYS) delete ov[k];
        settings.set('themeOverrides', ov);
        settings.set('accent', /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : '');
    },

    /** Selecting a theme resets overrides and loads its effect defaults. */
    select(id) {
        const t = this.get(id);
        settings.set('theme', t.id);
        settings.set('themeOverrides', {});
        settings.set('fx', { ...(t.fx || {}) });
        settings.set('glow', t.glow ?? 1);
        if (t.font) settings.set('font', t.font);
        this.apply();
    },

    saveCustom(name) {
        const cur = this.current();
        const t = {
            id: uid('theme'), name: name || 'Mi tema', custom: true,
            vars: { ...cur.vars, ...(settings.get('accent') ? accentVars(settings.get('accent')) : {}), ...(settings.get('themeOverrides') || {}) },
            fx: { ...(settings.get('fx') || {}) }, glow: settings.get('glow'), font: settings.get('font')
        };
        settings.set('customThemes', [...(settings.get('customThemes') || []), t]);
        settings.set('theme', t.id);
        settings.set('themeOverrides', {});
        settings.set('accent', '');
        this.apply();
        return t;
    },
    deleteCustom(id) {
        settings.set('customThemes', (settings.get('customThemes') || []).filter(t => t.id !== id));
        if (settings.get('theme') === id) this.select('bxc-minimal');
    },
    exportTheme(id) {
        const t = this.get(id);
        return JSON.stringify({ format: 'bxc-theme', version: 1, name: t.name, vars: t.vars, fx: t.fx, glow: t.glow, font: t.font }, null, 2);
    },
    importTheme(text) {
        const j = JSON.parse(text);
        if (j.format !== 'bxc-theme' || typeof j.vars !== 'object') throw new Error('No es un tema BXC');
        const vars = {};
        for (const [k, v] of Object.entries(j.vars)) {
            if (/^--[a-z0-9-]{1,30}$/.test(k) && /^[#a-zA-Z0-9(),.\s%-]{1,60}$/.test(String(v))) vars[k] = String(v);
        }
        const t = { id: uid('theme'), name: String(j.name || 'Importado').slice(0, 40), custom: true, vars, fx: j.fx || {}, glow: +j.glow || 1, font: FONTS.includes(j.font) ? j.font : undefined };
        settings.set('customThemes', [...(settings.get('customThemes') || []), t]);
        return t;
    }
};

settings.on('*', () => themes.apply());
