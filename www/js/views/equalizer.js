/**
 * EQUALIZER — android.media.audiofx Equalizer / BassBoost / Virtualizer attached to the
 * player's audio session, plus balance and pre-amp (custom AudioProcessor in the
 * ExoPlayer pipeline). Headphone/output profiles store a full snapshot.
 */
import { h, icon, paintRange } from '../core/dom.js';
import { native } from '../native/bridge.js';
import { settings } from '../core/settings.js';
import { pageHeader, stateBox, toast, prompt, confirmDialog } from '../components/ui.js';
import { rangeRow, switchRow, section, selectRow } from './shared.js';

/** BXC presets as gain curves (dB) over frequency; applied to whatever bands the device exposes. */
const CURVES = {
    'BXC Flat': () => 0,
    'BXC Bass': f => f < 120 ? 6 : f < 400 ? 3 : f > 6000 ? 1 : 0,
    'BXC Vocal': f => f < 200 ? -2 : f < 800 ? 1 : f < 4000 ? 4 : 1,
    'BXC Treble': f => f > 6000 ? 6 : f > 2500 ? 3 : 0,
    'BXC Loudness': f => f < 150 ? 5 : f > 8000 ? 4 : f > 3000 ? 1 : -1,
    'BXC Night': f => f < 100 ? -4 : f < 300 ? -2 : f > 8000 ? -2 : 1
};

export function render(root) {
    let info = null;
    const body = h('div', { class: 'eq' });
    root.append(pageHeader('Equalizer', 'Audio FX · sesión del reproductor'), body);

    const curve = h('canvas', { class: 'eq__curve' });
    function drawCurve() {
        if (!info || !info.bands?.length) return;
        const dpr = window.devicePixelRatio || 1, w = curve.clientWidth, hh = curve.clientHeight;
        curve.width = w * dpr; curve.height = hh * dpr;
        const ctx = curve.getContext('2d');
        ctx.scale(dpr, dpr);
        const cs = getComputedStyle(document.documentElement);
        ctx.strokeStyle = cs.getPropertyValue('--line').trim(); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, hh / 2); ctx.lineTo(w, hh / 2); ctx.stroke();
        ctx.strokeStyle = cs.getPropertyValue('--accent').trim(); ctx.lineWidth = 1.6;
        ctx.beginPath();
        info.bands.forEach((b, i) => {
            const x = info.bands.length === 1 ? w / 2 : (i / (info.bands.length - 1)) * (w - 20) + 10;
            const y = hh / 2 - (b.level / (info.max || 1500)) * (hh / 2 - 6);
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        ctx.stroke();
    }

    async function load() {
        try { info = await native.fxInfo(); }
        catch (e) { info = { available: false, error: String(e.message || e) }; }
        draw();
    }

    function applyCurve(name) {
        const fn = CURVES[name];
        info.bands.forEach(b => {
            const mb = Math.max(info.min, Math.min(info.max, Math.round(fn(b.hz) * 100)));
            b.level = mb;
            native.fxBand(b.index, mb).catch(() => {});
        });
        info.preset = -1;
        draw();
    }

    function draw() {
        body.innerHTML = '';
        if (!info || !info.available) {
            body.appendChild(stateBox({ icon: 'eq', title: 'Ecualizador no disponible', text: (info?.error || 'El dispositivo no expone efectos de audio.') + ' Inicia la reproducción y vuelve a intentar: el ecualizador se adjunta a la sesión de audio del reproductor.', actions: [{ label: 'Reintentar', primary: true, onClick: load }] }));
        }
        if (info && info.available) {
            body.appendChild(switchRow('Ecualizador activo', `Sesión de audio #${info.session} · ${info.bands.length} bandas`, info.enabled, async v => { info = await native.fxEnable(v); draw(); }));
            const presetOpts = [['-1', 'Personalizado'], ...info.presets.map((p, i) => [String(i), p]), ...Object.keys(CURVES).map(k => ['bxc:' + k, k])];
            body.appendChild(selectRow('Preset', presetOpts, String(info.preset), async v => {
                if (v.startsWith('bxc:')) applyCurve(v.slice(4));
                else if (v !== '-1') { info = await native.fxPreset(+v); draw(); }
            }));
            body.appendChild(curve);
            const bands = h('div', { class: 'eq__bands', style: { opacity: info.enabled ? 1 : 0.45 } });
            for (const b of info.bands) {
                const db = h('div', { class: 'db' }, fmtDb(b.level));
                const input = h('input', { class: 'range range--v', type: 'range', min: info.min, max: info.max, step: 50, value: b.level, 'aria-label': `${fmtHz(b.hz)}` });
                paintRange(input);
                input.addEventListener('input', () => { paintRange(input); b.level = +input.value; db.textContent = fmtDb(b.level); drawCurve(); native.fxBand(b.index, b.level).catch(() => {}); });
                bands.appendChild(h('div', { class: 'eq__band' }, db, input, h('div', { class: 'hz' }, fmtHz(b.hz))));
            }
            body.appendChild(bands);
            requestAnimationFrame(drawCurve);
            body.appendChild(section('Efectos',
                info.bassSupported ? rangeRow('Bass boost', { min: 0, max: 1000, step: 10, value: info.bass, format: v => Math.round(v / 10) + '%', onInput: v => native.fxBass(Math.round(v)).catch(() => {}) }) : h('p', { class: 'dim' }, 'Bass boost no soportado por este dispositivo.'),
                info.virtSupported ? rangeRow('Virtualizador (espacialidad)', { min: 0, max: 1000, step: 10, value: info.virt, format: v => Math.round(v / 10) + '%', onInput: v => native.fxVirt(Math.round(v)).catch(() => {}) }) : h('p', { class: 'dim' }, 'Virtualizador no soportado por este dispositivo/salida.')));
        }
        const au = settings.get('audio');
        body.appendChild(section('Salida',
            rangeRow('Balance L/R', { min: -1, max: 1, step: 0.05, value: au.balance, format: v => v === 0 ? 'C' : (v < 0 ? 'L ' : 'R ') + Math.round(Math.abs(v) * 100) + '%', onInput: v => native.setBalance(v).catch(() => {}), onChange: v => settings.set('audio.balance', v) }),
            rangeRow('Ganancia (pre-amp)', { min: -12, max: 12, step: 0.5, value: au.preamp, format: v => (v > 0 ? '+' : '') + (+v).toFixed(1) + ' dB', onInput: v => native.setPreamp(v).catch(() => {}), onChange: v => settings.set('audio.preamp', v) }),
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'ReplayGain: Android no expone las etiquetas ReplayGain mediante MediaMetadataRetriever, por lo que no se aplica automáticamente. Usa la ganancia para nivelar manualmente.')));
        body.appendChild(profilesSection());
    }

    function snapshot() {
        return { bands: (info?.bands || []).map(b => b.level), bass: info?.bass || 0, virt: info?.virt || 0, enabled: !!info?.enabled, balance: settings.get('audio.balance'), preamp: settings.get('audio.preamp') };
    }
    async function applyProfile(name) {
        const p = settings.get('audio.profiles')?.[name];
        if (!p) return;
        if (info?.available) {
            info = await native.fxEnable(p.enabled);
            p.bands.forEach((lv, i) => { if (info.bands[i]) { info.bands[i].level = lv; native.fxBand(i, lv).catch(() => {}); } });
            native.fxBass(p.bass).catch(() => {}); info.bass = p.bass;
            native.fxVirt(p.virt).catch(() => {}); info.virt = p.virt;
        }
        settings.set('audio.balance', p.balance); native.setBalance(p.balance).catch(() => {});
        settings.set('audio.preamp', p.preamp); native.setPreamp(p.preamp).catch(() => {});
        settings.set('audio.profile', name);
        toast(`Perfil “${name}” aplicado`);
        draw();
    }
    function profilesSection() {
        const profiles = settings.get('audio.profiles') || {};
        const names = Object.keys(profiles);
        return section('Perfiles de auriculares / salida',
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)', marginTop: 0 } }, 'Guarda la configuración actual (EQ, bass, virtualizador, balance y ganancia) para cada auricular o parlante.'),
            names.length ? h('div', { class: 'linklist' }, names.map(n => h('div', { class: 'linkrow' },
                h('span', { html: icon(settings.get('audio.profile') === n ? 'check' : 'bluetooth') }),
                h('div', {}, h('div', { class: 'linkrow__title' }, n)),
                h('div', { style: { display: 'flex', gap: '6px' } },
                    h('button', { class: 'btn btn--sm', on: { click: () => applyProfile(n) } }, 'Aplicar'),
                    h('button', { class: 'icon-btn', 'aria-label': 'Eliminar perfil', html: icon('trash'), on: { click: async () => {
                        if (!await confirmDialog('Eliminar perfil', `¿Eliminar “${n}”?`, { ok: 'Eliminar', danger: true })) return;
                        const all = { ...profiles }; delete all[n]; settings.set('audio.profiles', all); draw();
                    } } }))))) : null,
            h('button', { class: 'btn btn--sm', html: icon('plus'), style: { marginTop: '10px' }, on: { click: async () => {
                const n = await prompt('Nuevo perfil', { placeholder: 'Ej: Auriculares Sony, Auto, Parlante' });
                if (!n) return;
                settings.set('audio.profiles', { ...profiles, [n.slice(0, 40)]: snapshot() });
                settings.set('audio.profile', n.slice(0, 40));
                toast('Perfil guardado'); draw();
            } } }, 'Guardar configuración actual como perfil'));
    }

    body.appendChild(h('div', { class: 'state' }, h('div', { class: 'spinner' })));
    load();
    const onResize = () => drawCurve();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
}

const fmtDb = mb => (mb > 0 ? '+' : '') + (mb / 100).toFixed(1);
const fmtHz = hz => hz >= 1000 ? (hz / 1000).toFixed(hz >= 10000 ? 0 : 1) + 'k' : Math.round(hz) + '';
