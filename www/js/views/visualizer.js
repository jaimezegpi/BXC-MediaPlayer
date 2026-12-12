/**
 * VISUALIZER — full stage, selector and per-visualizer configuration.
 * All visualizers draw from the real analysis frame (native PCM tap / Web Audio).
 */
import { h, icon } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { router } from '../core/router.js';
import { settings } from '../core/settings.js';
import { viz, frame } from '../visualizers/engine.js';
import { player } from '../player/player.js';
import { native } from '../native/bridge.js';
import { pageHeader, toast } from '../components/ui.js';
import { rangeRow, switchRow, section, selectRow } from './shared.js';

export function render(root) {
    const canvas = h('canvas', { 'aria-label': 'Visualizador de audio' });
    const title = h('div', { class: 't' }), sub = h('div', { class: 's' });
    const tag = h('div', { class: 'vizstage__tag' });
    const note = h('div', { class: 'vizstage__note' });
    const hud = h('div', { class: 'vizstage__hud' }, h('div', { class: 'grow' }, title, sub));
    const stage = h('div', { class: 'vizstage brackets' }, canvas, tag, note, hud);
    const handle = viz.mount(canvas, { id: settings.get('viz.active') });

    const step = dir => {
        const list = viz.list();
        const i = list.findIndex(d => d.id === handle.id);
        const next = list[(i + dir + list.length) % list.length];
        select(next.id);
    };
    const select = id => { settings.set('viz.active', id); handle.setViz(id); upd(); };
    const fullscreen = () => {
        stage.classList.toggle('is-fullscreen');
        if (stage.classList.contains('is-fullscreen')) document.documentElement.requestFullscreen?.().catch(() => {});
        else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
    stage.addEventListener('dblclick', fullscreen);
    let tx = 0;
    stage.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); }, { passive: true });

    function upd() {
        const d = viz.get(handle.id);
        const i = viz.list().findIndex(x => x.id === handle.id);
        tag.textContent = `/// VIZ ${String(i + 1).padStart(2, '0')}/${String(viz.list().length).padStart(2, '0')} · ${(d?.name || '').toUpperCase()}`;
        const t = player.current();
        title.textContent = t ? t.title : 'Sin reproducción';
        sub.textContent = t ? [t.artist, t.album].filter(Boolean).join(' · ') : 'Reproduce algo para ver el audio';
        hud.style.display = settings.get('viz.showHud') ? '' : 'none';
        note.textContent = !player.state.playing ? 'EN PAUSA · SEÑAL EN REPOSO' : frame.live ? `LIVE · ${frame.sampleRate ? Math.round(frame.sampleRate / 100) / 10 + ' kHz' : ''}` : 'ESPERANDO SEÑAL';
    }
    const playBtn = h('button', { class: 'icon-btn', 'aria-label': 'Reproducir/Pausar', on: { click: () => player.toggle() } });
    const updPlay = () => { playBtn.innerHTML = icon(player.state.playing ? 'pause' : 'play'); };
    updPlay();
    upd();
    const noteT = setInterval(upd, 1000);

    root.append(
        pageHeader('Visualizer', 'Real-time audio analysis', [
            h('button', { class: 'icon-btn', 'aria-label': 'Anterior', html: icon('prev'), on: { click: () => step(-1) } }),
            playBtn,
            h('button', { class: 'icon-btn', 'aria-label': 'Siguiente', html: icon('next'), on: { click: () => step(1) } }),
            h('button', { class: 'icon-btn', 'aria-label': 'Pantalla completa', html: icon('expand'), on: { click: fullscreen } }),
            h('button', { class: 'btn btn--sm', html: icon('grid'), on: { click: () => router.go('viz-select') } }, 'Elegir'),
            h('button', { class: 'btn btn--sm', html: icon('settings'), on: { click: () => router.go('viz-config') } }, 'Ajustar')
        ]),
        stage,
        h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)', marginTop: '8px' } }, 'Desliza o usa ◀ ▶ para cambiar · doble toque: pantalla completa · el análisis se suspende con la app en segundo plano.')
    );
    const offs = [bus.on('player:track', upd), bus.on('viz:registry', upd), bus.on('player:state', updPlay)];
    const esc = e => { if (e.key === 'Escape' && stage.classList.contains('is-fullscreen')) { e.stopPropagation(); fullscreen(); } };
    document.addEventListener('keydown', esc, true);
    return () => { handle.destroy(); clearInterval(noteT); offs.forEach(f => f()); document.removeEventListener('keydown', esc, true); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
}

export function renderSelect(root) {
    const draw = () => {
        root.innerHTML = '';
        const active = settings.get('viz.active');
        const list = viz.list();
        root.append(pageHeader('Visualizadores', `${list.length} disponibles`, [
            h('button', { class: 'btn btn--sm', html: icon('puzzle'), on: { click: () => router.go('plugins') } }, 'Plugins')
        ]));
        const preview = h('canvas');
        const prevBox = h('div', { class: 'vizstage brackets', style: { height: '200px', minHeight: '0', marginBottom: '14px' } }, preview, h('div', { class: 'vizstage__tag' }, '/// PREVIEW'));
        const handle = viz.mount(preview, { id: active });
        root.appendChild(prevBox);
        root.appendChild(h('div', { class: 'linklist' }, list.map((d, i) => h('button', {
            class: 'linkrow' + (d.id === active ? ' is-active' : ''),
            on: { click: e => { settings.set('viz.active', d.id); handle.setViz(d.id); root.querySelectorAll('.linkrow').forEach(b => b.classList.remove('is-active')); e.currentTarget.classList.add('is-active'); } }
        }, h('span', { class: 'label' }, String(i + 1).padStart(2, '0')),
            h('div', {}, h('div', { class: 'linkrow__title' }, d.name), h('div', { class: 'linkrow__desc' }, (d.desc || '') + (d.plugin ? ` · plugin de ${d.author}` : ''))),
            h('span', { class: 'linkrow__go', html: icon(d.id === active ? 'check' : 'chevron') })))));
        root.appendChild(h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px' } },
            h('button', { class: 'btn btn--primary', html: icon('viz'), on: { click: () => router.go('visualizer') } }, 'Abrir escenario'),
            h('button', { class: 'btn', html: icon('settings'), on: { click: () => router.go('viz-config') } }, 'Configurar')));
        return handle;
    };
    let handle = draw();
    const off = bus.on('viz:registry', () => { handle.destroy(); handle = draw(); });
    return () => { off(); handle.destroy(); };
}

export function renderConfig(root) {
    const id = settings.get('viz.active');
    const def = viz.get(id);
    const preview = h('canvas');
    const handle = viz.mount(preview, { id });
    const cur = viz.settingsFor(id);
    const controls = (def?.settings || []).map(s => {
        if (s.type === 'bool') return switchRow(s.label, null, cur[s.key], v => viz.setSetting(id, s.key, v));
        if (s.type === 'select') return selectRow(s.label, (s.options || []).map(o => [o, o]), cur[s.key], v => viz.setSetting(id, s.key, v));
        if (s.type === 'color') {
            const inp = h('input', { type: 'color', value: cur[s.key] || '#ffffff', on: { input: () => viz.setSetting(id, s.key, inp.value) } });
            return h('div', { class: 'colorrow' }, h('span', {}, s.label), inp, h('span'));
        }
        return rangeRow(s.label, { min: s.min, max: s.max, step: s.step, value: cur[s.key], format: v => (s.step >= 1 ? Math.round(v) : (+v).toFixed(2)), onChange: v => viz.setSetting(id, s.key, v) });
    });
    root.append(pageHeader('Ajustes del visualizador', def?.name || id, [
        h('button', { class: 'btn btn--sm', on: { click: () => { const all = { ...(settings.get('viz.settings') || {}) }; delete all[id]; settings.set('viz.settings', all); toast('Valores por defecto restaurados'); router.refresh(); } } }, 'Restablecer')
    ]),
    h('div', { class: 'vizstage brackets', style: { height: '200px', minHeight: '0', marginBottom: '14px' } }, preview),
    section(def?.name || 'Visualizador', ...(controls.length ? controls : [h('p', { class: 'dim' }, 'Este visualizador no tiene ajustes.')])),
    section('Global',
        rangeRow('Sensibilidad', { min: 0.3, max: 3, step: 0.05, value: settings.get('viz.sensitivity'), format: v => (+v).toFixed(2) + '×', onChange: v => settings.set('viz.sensitivity', v) }),
        rangeRow('Compensación de latencia', { min: 0, max: 600, step: 10, value: settings.get('viz.latency'), format: v => Math.round(v) + ' ms', onChange: v => { settings.set('viz.latency', v); native.vizLatency(v).catch(() => {}); } }),
        rangeRow('FPS del análisis', { min: 10, max: 60, step: 5, value: settings.get('perf.vizFps'), format: v => Math.round(v) + ' fps', onChange: v => { settings.set('perf.vizFps', v); settings.set('profile', 'custom'); } }),
        switchRow('Mostrar título sobre el visualizador', null, settings.get('viz.showHud'), v => settings.set('viz.showHud', v)),
        h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'La latencia compensa el búfer de salida de audio para sincronizar imagen y sonido (por defecto 180 ms; con Bluetooth suele requerir 250–400 ms).')));
    return () => handle.destroy();
}
