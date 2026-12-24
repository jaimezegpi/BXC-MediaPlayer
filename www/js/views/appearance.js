/**
 * APPEARANCE — theme selector, theme editor (colors), typography, effects and backgrounds.
 */
import { h, icon } from '../core/dom.js';
import { router } from '../core/router.js';
import { settings } from '../core/settings.js';
import { themes, FONTS, ACCENTS } from '../themes/themes.js';
import { background } from '../themes/background.js';
import { native } from '../native/bridge.js';
import { pageHeader, toast, prompt, confirmDialog } from '../components/ui.js';
import { rangeRow, switchRow, section, linkRow, selectRow, segmented, saveText, pickText } from './shared.js';

/** Accent picker: presets, custom colour, or the theme's own. */
function accentSection(onDone) {
    const box = h('div', { class: 'accents' });
    const draw = () => {
        const cur = settings.get('accent');
        const inp = h('input', { type: 'color', value: cur || '#ffffff', 'aria-label': 'Color de acento personalizado' });
        const pick = c => { themes.setAccent(c); draw(); onDone && onDone(); };
        inp.addEventListener('input', () => themes.setAccent(inp.value));
        inp.addEventListener('change', () => pick(inp.value));
        box.replaceChildren(
            h('button', { class: 'chip' + (cur ? '' : ' is-active'), on: { click: () => pick('') } }, 'Del tema'),
            ...ACCENTS.map(c => h('button', { class: 'accent' + (c === cur ? ' is-active' : ''), style: { background: c }, 'aria-label': 'Acento ' + c, on: { click: () => pick(c) } })),
            h('label', { class: 'accent accent--custom' + (cur && !ACCENTS.includes(cur) ? ' is-active' : ''), title: 'Personalizado' }, inp));
    };
    draw();
    return section('Color de acento', box, h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)', margin: '10px 0 0' } }, 'Se aplica sobre cualquier tema: botones, avance, volumen, selección y visualizadores. El último cuadro permite elegir cualquier color.'));
}

export function render(root) {
    const draw = () => {
        root.innerHTML = '';
        const active = settings.get('theme');
        root.append(pageHeader('Apariencia', 'Appearance'),
            h('div', { class: 'sec-h' }, 'Temas', h('span', { class: 'sec-h__line' })),
            h('div', { class: 'swatches' }, themes.all().map(t => {
                const v = t.vars;
                return h('button', { class: 'swatch' + (t.id === active ? ' is-active' : ''), on: { click: () => { themes.select(t.id); draw(); } } },
                    h('div', { class: 'swatch__preview', style: { background: v['--bg'], border: `1px solid ${v['--line-2']}` } },
                        h('i', { style: { background: v['--fg'] } }), h('i', { style: { background: v['--accent'] } }), h('i', { style: { background: v['--viz'] } })),
                    h('div', { class: 'swatch__name' }, (t.id === active ? '▸ ' : '') + t.name + (t.custom ? ' ·' : '')));
            })),
            h('div', { style: { height: '14px' } }),
            accentSection(),
            h('div', { class: 'linklist', style: { marginBottom: '14px' } },
                linkRow('edit', 'Editor de tema', 'Colores, efectos y guardar como tema propio', () => router.go('theme-editor')),
                linkRow('image', 'Fondos', 'Sólido, degradado, imagen, GIF, video, dinámico o el del launcher', () => router.go('backgrounds'))),
            section('Tipografía',
                selectRow('Fuente', FONTS.map(f => [f, f === 'monospace' ? 'Monoespaciada del sistema' : f]), settings.get('font'), v => settings.set('font', v)),
                rangeRow('Tamaño', { min: 0.8, max: 1.4, step: 0.05, value: settings.get('fontScale'), format: v => Math.round(v * 100) + '%', onChange: v => settings.set('fontScale', v) }),
                rangeRow('Grosor', { min: 300, max: 700, step: 100, value: settings.get('fontWeight'), format: v => String(v), onChange: v => settings.set('fontWeight', v) }),
                rangeRow('Espaciado de letras', { min: 0, max: 0.2, step: 0.01, value: settings.get('tracking'), format: v => (+v).toFixed(2) + 'em', onChange: v => settings.set('tracking', v) })),
            section('Efectos',
                ...[['scanlines', 'Scanlines'], ['grid', 'Retícula de fondo'], ['glitch', 'Glitch en títulos'], ['vignette', 'Viñeta']].map(([k, l]) =>
                    switchRow(l, null, settings.get('fx')?.[k], v => settings.set('fx', { ...settings.get('fx'), [k]: v }))),
                rangeRow('Intensidad del brillo (glow)', { min: 0, max: 2, step: 0.1, value: settings.get('glow'), format: v => (+v).toFixed(1), onChange: v => settings.set('glow', v) }),
                rangeRow('Opacidad de la interfaz', { min: 0.6, max: 1, step: 0.02, value: settings.get('uiOpacity'), format: v => Math.round(v * 100) + '%', onChange: v => settings.set('uiOpacity', v) }),
                switchRow('Carátulas en monocromo', 'Fiel al estilo BXC', settings.get('artGrayscale'), v => settings.set('artGrayscale', v)),
                h('div', { class: 'field' }, h('div', { class: 'field__label' }, 'Densidad'), segmented([['auto', 'Automática'], ['compact', 'Compacta']], settings.get('layout'), v => settings.set('layout', v)))));
    };
    draw();
}

const EDITABLE = [
    ['--bg', 'Fondo'], ['--fg', 'Texto'], ['--accent', 'Acento'], ['--accent-ink', 'Texto sobre acento'],
    ['--viz', 'Visualizador'], ['--indicator', 'Indicadores'], ['--danger', 'Error / peligro']
];
const toHex = v => {
    v = String(v || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    if (/^#[0-9a-f]{3}$/i.test(v)) return '#' + v.slice(1).split('').map(c => c + c).join('');
    const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    return m ? '#' + [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2, '0')).join('') : '#ffffff';
};

export function renderEditor(root) {
    const draw = () => {
        root.innerHTML = '';
        const cur = themes.current();
        const cs = getComputedStyle(document.documentElement);
        const rows = EDITABLE.map(([k, label]) => {
            const val = toHex(cs.getPropertyValue(k));
            const hex = h('span', { class: 'hex' }, val);
            const inp = h('input', { type: 'color', value: val, 'aria-label': label });
            inp.addEventListener('input', () => {
                hex.textContent = inp.value;
                const ov = { ...(settings.get('themeOverrides') || {}), [k]: inp.value };
                if (k === '--fg') Object.assign(ov, derive(inp.value));
                settings.set('themeOverrides', ov);
            });
            return h('div', { class: 'colorrow' }, h('span', {}, label), hex, inp);
        });
        root.append(pageHeader('Editor de tema', `Base: ${cur.name}`, [
            h('button', { class: 'btn btn--sm', on: { click: () => { settings.set('themeOverrides', {}); draw(); } } }, 'Deshacer cambios')
        ]),
        accentSection(draw),
        section('Colores', ...rows),
        section('Guardar y compartir',
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                h('button', { class: 'btn btn--sm btn--primary', html: icon('plus'), on: { click: async () => { const n = await prompt('Guardar como tema', { value: cur.name + ' (mío)' }); if (n) { themes.saveCustom(n); toast('Tema guardado'); draw(); } } } }, 'Guardar como tema'),
                h('button', { class: 'btn btn--sm', html: icon('export'), on: { click: () => saveText(`${cur.name}.bxctheme.json`, 'application/json', themes.exportTheme(cur.id)) } }, 'Exportar'),
                h('button', { class: 'btn btn--sm', html: icon('import'), on: { click: async () => {
                    try { const f = await pickText(); if (!f) return; const t = themes.importTheme(f.text); themes.select(t.id); toast(`Tema “${t.name}” importado`); draw(); }
                    catch (e) { toast('Tema inválido: ' + e.message, { error: true }); }
                } } }, 'Importar'),
                cur.custom ? h('button', { class: 'btn btn--sm btn--danger', html: icon('trash'), on: { click: async () => { if (await confirmDialog('Eliminar tema', `¿Eliminar “${cur.name}”?`, { ok: 'Eliminar', danger: true })) { themes.deleteCustom(cur.id); draw(); } } } }, 'Eliminar') : null)),
        h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'Al cambiar el color de texto se recalculan automáticamente los tonos secundarios y las líneas.'));
    };
    draw();
}

function derive(fg) {
    const n = parseInt(fg.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const a = x => `rgba(${r},${g},${b},${x})`;
    return { '--fg-2': a(.64), '--fg-3': a(.38), '--line': a(.16), '--line-2': a(.30), '--line-strong': a(.85), '--panel': a(.025), '--panel-2': a(.05) };
}

export function renderBackgrounds(root) {
    const draw = () => {
        root.innerHTML = '';
        const bg = settings.get('background');
        const set = (k, v) => settings.set('background', { ...settings.get('background'), [k]: v });
        const pick = async (kind) => {
            const mimes = kind === 'video' ? ['video/mp4', 'video/webm'] : kind === 'gif' ? ['image/gif'] : ['image/jpeg', 'image/png', 'image/webp'];
            try {
                const files = await native.pickFiles(mimes, false);
                if (!files.length) return;
                const old = settings.get('background').url;
                const r = await native.copyBackground(files[0].uri);
                if (old && old.startsWith('/_bxc_/bg/') && old !== r.url) native.deleteBackground(old).catch(() => {});
                settings.set('background', { ...settings.get('background'), type: kind, url: r.url, name: files[0].name || '' });
                toast('Fondo aplicado'); draw();
            } catch (e) { if (String(e) !== 'CANCELLED') toast('No se pudo usar el archivo: ' + (e.message || e), { error: true }); }
        };
        const useLauncher = async () => {
            try {
                const r = await background.useLauncher();
                if (r.applied) toast('Fondo de BXC-Minimal 512 aplicado');
                else toast(!r.installed ? 'BXC-Minimal 512 no está instalado'
                    : !r.supported ? 'Actualiza BXC-Minimal 512 a la versión 1.3.0 o superior'
                        : 'Abre BXC-Minimal 512 una vez para que comparta su fondo', { error: true });
            } catch (e) { toast('No se pudo leer el fondo del launcher: ' + (e.message || e), { error: true }); }
            draw();
        };
        const type = bg.type;
        const params = [];
        if (type === 'launcher') params.push(
            h('p', { class: 'dim' }, 'Usa el fondo, el oscurecido y el desenfoque de BXC-Minimal 512. Se actualiza solo al volver a la app.'),
            h('button', { class: 'btn btn--sm', on: { click: useLauncher } }, 'Actualizar ahora'));
        if (type === 'solid') params.push(h('div', { class: 'colorrow' }, h('span', {}, 'Color'), h('span', { class: 'hex' }, bg.color), h('input', { type: 'color', value: toHex(bg.color), on: { input: e => set('color', e.target.value) } })));
        if (type === 'gradient') params.push(
            h('div', { class: 'colorrow' }, h('span', {}, 'Color 1'), h('span'), h('input', { type: 'color', value: toHex(bg.c1), on: { input: e => set('c1', e.target.value) } })),
            h('div', { class: 'colorrow' }, h('span', {}, 'Color 2'), h('span'), h('input', { type: 'color', value: toHex(bg.c2), on: { input: e => set('c2', e.target.value) } })),
            rangeRow('Ángulo', { min: 0, max: 360, step: 5, value: bg.angle, format: v => v + '°', onChange: v => set('angle', v) }));
        if (['image', 'gif', 'video'].includes(type)) params.push(
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '10px' } },
                h('button', { class: 'btn btn--sm btn--primary', html: icon('import'), on: { click: () => pick(type) } }, bg.url ? 'Cambiar archivo' : 'Elegir archivo'),
                h('span', { class: 'label' }, bg.url ? bg.name || 'archivo' : 'Ningún archivo')),
            rangeRow('Escala', { min: 1, max: 2, step: 0.05, value: bg.scale, format: v => (+v).toFixed(2) + '×', onChange: v => set('scale', v) }),
            rangeRow('Posición horizontal', { min: 0, max: 100, step: 1, value: bg.posX, format: v => v + '%', onChange: v => set('posX', v) }),
            rangeRow('Posición vertical', { min: 0, max: 100, step: 1, value: bg.posY, format: v => v + '%', onChange: v => set('posY', v) }));
        if (type === 'dynamic') params.push(
            selectRow('Fondo dinámico', [['grid', 'Retícula reactiva'], ['orbit', 'Órbitas reactivas']], bg.dynamic, v => set('dynamic', v)),
            rangeRow('Velocidad', { min: 0.2, max: 3, step: 0.1, value: bg.speed, format: v => (+v).toFixed(1) + '×', onChange: v => set('speed', v) }));
        if (type !== 'theme' && type !== 'launcher') params.push(
            rangeRow('Opacidad', { min: 0, max: 1, step: 0.05, value: bg.opacity, format: v => Math.round(v * 100) + '%', onChange: v => set('opacity', v) }),
            type !== 'solid' ? rangeRow('Desenfoque', { min: 0, max: 30, step: 1, value: bg.blur, format: v => v + ' px', onChange: v => set('blur', v) }) : null,
            type !== 'solid' ? rangeRow('Contraste', { min: 0.3, max: 2, step: 0.05, value: bg.contrast, format: v => (+v).toFixed(2), onChange: v => set('contrast', v) }) : null,
            type !== 'solid' ? rangeRow('Saturación', { min: 0, max: 2, step: 0.05, value: bg.saturation, format: v => (+v).toFixed(2), onChange: v => set('saturation', v) }) : null);

        root.append(pageHeader('Fondos', 'Backgrounds'),
            h('div', { class: 'chips', style: { marginBottom: '14px' } }, [['theme', 'Del tema'], ['launcher', 'BXC-Minimal 512'], ['solid', 'Sólido'], ['gradient', 'Degradado'], ['image', 'Imagen'], ['gif', 'GIF'], ['video', 'Video'], ['dynamic', 'Dinámico']].map(([k, l]) =>
                h('button', { class: 'chip' + (type === k ? ' is-active' : ''), on: { click: () => { if (k === 'launcher') return useLauncher(); set('type', k); draw(); } } }, l))),
            params.length ? section('Parámetros', ...params) : h('p', { class: 'dim' }, 'Se usa el fondo del tema activo.'),
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'GIF, video y fondos dinámicos se pausan con la app en segundo plano y se desactivan en el perfil ECO. Los archivos se copian al almacenamiento privado de la app (máx. 60 MB).'),
            h('button', { class: 'btn btn--sm', on: { click: () => background.refresh() } }, 'Recargar fondo'));
    };
    draw();
}
