/**
 * PLUGIN MANAGER + PLUGIN DETAIL — install visualizer packages (.bxcviz) after validation
 * and explicit user review. Plugins run in a sandboxed iframe without network or app access.
 */
import { h, icon, fmtDate } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { router } from '../core/router.js';
import { settings } from '../core/settings.js';
import { pluginManager, PLUGIN_API } from '../plugins/manager.js';
import { pageHeader, stateBox, toast, modal, confirmDialog } from '../components/ui.js';
import { pickText, section, switchRow } from './shared.js';

async function reviewAndInstall(text, source) {
    const r = await pluginManager.inspect(text);
    if (!r.ok) {
        await modal({ title: 'Paquete rechazado', body: h('div', {}, h('p', {}, 'El paquete no pasó la validación:'), h('ul', {}, r.errors.map(e => h('li', {}, e)))) });
        return;
    }
    const p = r.plugin;
    const ok = await modal({
        title: r.existing ? 'Actualizar plugin' : 'Instalar plugin',
        body: h('div', {},
            h('dl', { class: 'kv' },
                h('dt', {}, 'Nombre'), h('dd', {}, p.name),
                h('dt', {}, 'Autor'), h('dd', {}, p.author + ' (declarado por el paquete)'),
                h('dt', {}, 'Versión'), h('dd', {}, p.version + (r.existing ? ` (instalada: ${r.existing.version})` : '')),
                h('dt', {}, 'ID'), h('dd', {}, p.id),
                h('dt', {}, 'Tamaño'), h('dd', {}, (p.code.length / 1024).toFixed(1) + ' KB'),
                h('dt', {}, 'SHA-256'), h('dd', { style: { fontSize: 'var(--fs-xs)', wordBreak: 'break-all' } }, p.sha256 || '—'),
                h('dt', {}, 'Origen'), h('dd', {}, source)),
            p.description ? h('p', { class: 'dim' }, p.description) : null,
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'Se ejecutará en un entorno aislado (iframe sandbox, sin red, sin acceso a tus archivos, biblioteca ni ajustes). Solo recibe el análisis de audio y dibuja en su lienzo. Se desactiva automáticamente si falla repetidamente.')),
        actions: [{ label: 'Cancelar', value: false }, { label: r.existing ? 'Actualizar' : 'Instalar', value: true, primary: true }]
    });
    if (!ok) return;
    const rec = await pluginManager.install(p, source);
    toast(`Plugin “${rec.name}” instalado`);
    router.go('plugin', { id: rec.id });
}

export function render(root) {
    const draw = () => {
        root.innerHTML = '';
        const list = pluginManager.list();
        root.append(pageHeader('Plugins', `Visualizer SDK · API ${PLUGIN_API}`, [
            h('button', { class: 'btn btn--sm btn--primary', html: icon('import'), on: { click: async () => {
                try { const f = await pickText(['application/json', 'application/octet-stream', '*/*'], 400 * 1024); if (f) await reviewAndInstall(f.text, 'archivo: ' + (f.name || '')); }
                catch (e) { toast('No se pudo leer el archivo: ' + (e.message || e), { error: true }); }
            } } }, 'Instalar desde archivo'),
            h('button', { class: 'btn btn--sm', html: icon('puzzle'), on: { click: async () => {
                try { const t = await fetch('extensions/examples/pulse-rings.bxcviz').then(r => r.text()); await reviewAndInstall(t, 'ejemplo incluido'); }
                catch (e) { toast('No se pudo cargar el ejemplo', { error: true }); }
            } } }, 'Instalar ejemplo')
        ]));
        if (!list.length) root.appendChild(stateBox({ icon: 'puzzle', title: 'Sin plugins instalados', text: 'Los plugins agregan visualizadores. Instala el ejemplo “Pulse Rings” o un paquete .bxcviz creado con el SDK (carpeta sdk/ del repositorio).' }));
        else root.appendChild(h('div', { class: 'linklist' }, list.map(p => h('button', { class: 'linkrow', on: { click: () => router.go('plugin', { id: p.id }) } },
            h('span', { html: icon(p.enabled ? 'puzzle' : 'close') }),
            h('div', {}, h('div', { class: 'linkrow__title', style: { textTransform: 'none' } }, p.name), h('div', { class: 'linkrow__desc' }, `${p.version} · ${p.author} · ${p.enabled ? 'activo' : 'desactivado'}${pluginManager.errorsOf(p.id) ? ' · ⚠ errores' : ''}`)),
            h('span', { class: 'linkrow__go', html: icon('chevron') })))));
        root.appendChild(section('Seguridad',
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)', margin: 0 } }, 'Cada paquete se valida (formato, ID, versión semver, API compatible, tamaño ≤ 200 KB), se muestra su huella SHA-256 y requiere tu confirmación. El código corre en un iframe con sandbox “allow-scripts” y CSP sin red (default-src \'none\'); no puede leer la biblioteca, los ajustes ni el sistema de archivos.')));
    };
    draw();
    return bus.on('plugins:changed', draw);
}

export function renderDetail(root, params) {
    const draw = () => {
        root.innerHTML = '';
        const p = pluginManager.get(params.id);
        if (!p) { root.appendChild(stateBox({ icon: 'alert', title: 'Plugin no encontrado', actions: [{ label: 'Volver', onClick: () => router.go('plugins') }] })); return; }
        root.append(pageHeader(p.name, 'Plugin detail'),
            section('Información', h('dl', { class: 'kv' },
                h('dt', {}, 'ID'), h('dd', {}, p.id),
                h('dt', {}, 'Autor'), h('dd', {}, p.author),
                h('dt', {}, 'Versión'), h('dd', {}, p.version),
                h('dt', {}, 'Licencia'), h('dd', {}, p.license || '—'),
                h('dt', {}, 'Instalado'), h('dd', {}, fmtDate(p.installedAt)),
                h('dt', {}, 'Origen'), h('dd', {}, p.source || '—'),
                h('dt', {}, 'SHA-256'), h('dd', { style: { fontSize: 'var(--fs-xs)', wordBreak: 'break-all' } }, p.sha256 || '—'),
                h('dt', {}, 'Errores'), h('dd', {}, String(pluginManager.errorsOf(p.id))),
                p.homepage ? h('dt', {}, 'Sitio') : null, p.homepage ? h('dd', {}, p.homepage) : null),
                p.description ? h('p', { class: 'dim' }, p.description) : null),
            section('Estado',
                switchRow('Activado', 'Disponible en el selector de visualizadores', p.enabled, v => pluginManager.setEnabled(p.id, v)),
                h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' } },
                    p.enabled ? h('button', { class: 'btn btn--sm btn--primary', html: icon('viz'), on: { click: () => { settings.set('viz.active', 'plugin:' + p.id); router.go('visualizer'); } } }, 'Usar ahora') : null,
                    h('button', { class: 'btn btn--sm btn--danger', html: icon('trash'), on: { click: async () => {
                        if (!await confirmDialog('Desinstalar plugin', `¿Desinstalar “${p.name}”?`, { ok: 'Desinstalar', danger: true })) return;
                        if (settings.get('viz.active') === 'plugin:' + p.id) settings.set('viz.active', 'spectrum');
                        await pluginManager.uninstall(p.id); router.go('plugins', {}, { replace: true });
                    } } }, 'Desinstalar'))));
    };
    draw();
    return bus.on('plugins:changed', draw);
}
