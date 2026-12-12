/**
 * IMPORT + EXPLORER/SOURCES — files, multiple files, folders (SAF), device scan (MediaStore),
 * registered sources, rescans, excluded folders, inaccessible files, library trash, duplicates.
 */
import { h, icon, fmtDate, fmtBytes } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { router } from '../core/router.js';
import { native } from '../native/bridge.js';
import { library } from '../library/library.js';
import { settings } from '../core/settings.js';
import * as importer from '../library/importer.js';
import { pageHeader, toast, confirmDialog, prompt, stateBox, noPermissionBox } from '../components/ui.js';
import { trackList } from '../components/tracks.js';

function progressBox() {
    const bar = h('span', { style: { width: '0%' } });
    const l = h('span'), r = h('span');
    const box = h('div', { class: 'importprog', hidden: true }, h('div', { class: 'row1' }, l, r), h('div', { class: 'progress' }, bar));
    const upd = s => {
        const active = s.running || s.phase === 'metadata';
        box.hidden = !active && s.phase !== 'done';
        const names = { files: 'Importando archivos', folder: 'Indexando carpeta', mediastore: 'Escaneando dispositivo', rescan: 'Reescaneando fuentes', verify: 'Verificando archivos', metadata: 'Leyendo metadatos y portadas', done: 'Completado', idle: 'Listo', error: 'Error' };
        l.textContent = names[s.phase] || s.phase;
        r.textContent = s.total ? `${s.done || 0} / ${s.total}` : s.phase === 'done' ? `+${s.added} nuevos · ${s.updated} act. · ${s.dups} duplicados omitidos` : '';
        bar.style.width = s.total ? `${Math.min(100, (s.done || 0) / s.total * 100)}%` : active ? '30%' : '100%';
    };
    upd(importer.status);
    return { el: box, off: bus.on('import:progress', upd) };
}

async function runImport(fn, label) {
    try {
        const r = await fn();
        if (r) toast(`${label}: ${r.added} nuevos, ${r.updated} actualizados${r.dups ? `, ${r.dups} duplicados omitidos` : ''}`);
        return r;
    } catch (e) {
        const msg = String(e?.message || e);
        if (msg === 'CANCELLED') return null;
        if (e?.code === 'PERMISSION_DENIED' || msg.includes('PERMISSION')) { toast('Permiso de medios denegado', { error: true }); throw e; }
        toast(`${label}: ${msg}`, { error: true });
        return null;
    }
}

export function render(root) {
    const prog = progressBox();
    const permBox = h('div');
    const card = (ic, title, desc, fn) => h('button', { class: 'linkrow', on: { click: fn } }, h('span', { html: icon(ic) }), h('div', {}, h('div', { class: 'linkrow__title' }, title), h('div', { class: 'linkrow__desc' }, desc)), h('span', { class: 'linkrow__go', html: icon('chevron') }));
    root.append(
        pageHeader('Importar', 'Media import'),
        prog.el,
        permBox,
        h('div', { class: 'panel' },
            h('div', { class: 'panel__h' }, 'Fuentes'),
            h('div', { class: 'linklist' },
                card('note', 'Seleccionar archivos', 'Uno o varios archivos de audio/video (Storage Access Framework)', () => runImport(importer.importFiles, 'Archivos')),
                card('folder', 'Seleccionar carpeta completa', 'Indexa una carpeta y sus subcarpetas; queda registrada para reescanear', () => runImport(importer.importFolder, 'Carpeta')),
                card('storage', 'Escanear dispositivo (MediaStore)', 'Toda la música y videos del almacenamiento local y tarjetas SD', async () => {
                    try { await runImport(() => importer.importMediaStore(['audio', 'video']), 'Dispositivo'); }
                    catch { permBox.replaceChildren(noPermissionBox(() => { permBox.innerHTML = ''; runImport(() => importer.importMediaStore(['audio', 'video']), 'Dispositivo').catch(() => {}); }, () => native.appSettings())); }
                }),
                card('mic', 'Solo audio del dispositivo', 'Escanear únicamente música, podcasts y audiolibros', () => runImport(() => importer.importMediaStore(['audio']), 'Audio').catch(() => {})),
                card('video', 'Solo videos del dispositivo', 'Escanear únicamente videos', () => runImport(() => importer.importMediaStore(['video']), 'Videos').catch(() => {})),
                card('globe', 'Ubicaciones externas', 'Google Drive, USB OTG, tarjetas SD u otros proveedores compatibles: usa “Seleccionar archivos/carpeta” y elige el proveedor en el selector del sistema', () => runImport(importer.importFolder, 'Carpeta')))),
        h('div', { class: 'panel' },
            h('div', { class: 'panel__h' }, 'Mantenimiento'),
            h('div', { class: 'linklist' },
                card('refresh', 'Actualizar biblioteca', 'Reescanea todas las fuentes registradas y detecta archivos nuevos o eliminados', () => runImport(importer.rescanAll, 'Actualización')),
                card('shield', 'Verificar archivos', 'Comprueba que cada archivo siga siendo accesible', () => runImport(importer.verifyLibrary, 'Verificación')),
                card('folder', 'Explorador y fuentes', 'Carpetas registradas, exclusiones, inaccesibles, papelera y duplicados', () => router.go('sources'))))
    );
    return () => prog.off();
}

/** EXPLORER / SOURCES */
export async function renderSources(root, params) {
    const tab = params.tab || 'sources';
    const tabs = [['sources', 'Fuentes'], ['folders', 'Carpetas'], ['excluded', 'Excluidas'], ['missing', 'Inaccesibles'], ['trash', 'Papelera'], ['dups', 'Duplicados']];
    root.append(pageHeader('Explorador', 'Sources & folders'),
        h('div', { class: 'chips', style: { marginBottom: '14px' } }, tabs.map(([id, l]) => h('button', { class: 'chip' + (id === tab ? ' is-active' : ''), on: { click: () => router.go('sources', { tab: id }, { replace: true }) } }, l))));
    const body = h('div');
    root.appendChild(body);
    let cleanup = null;

    if (tab === 'sources') {
        const list = await importer.sources();
        if (!list.length) body.appendChild(stateBox({ icon: 'folder', title: 'Sin fuentes registradas', text: 'Las carpetas importadas y el escaneo del dispositivo aparecen aquí.', actions: [{ label: 'Importar', primary: true, onClick: () => router.go('import') }] }));
        for (const s of list) {
            body.appendChild(h('div', { class: 'panel' },
                h('div', { class: 'panel__h' }, h('span', { html: icon(s.type === 'mediastore' ? 'storage' : 'folder'), style: { width: '18px' } }), h('span', { class: 'grow' }, s.name)),
                h('dl', { class: 'kv' }, h('dt', {}, 'Tipo'), h('dd', {}, s.type === 'mediastore' ? 'MediaStore' : 'Carpeta (SAF)'), h('dt', {}, 'Archivos'), h('dd', {}, String(s.count ?? '—')),
                    h('dt', {}, 'Último escaneo'), h('dd', {}, fmtDate(s.lastScan)), s.error ? h('dt', {}, 'Error') : null, s.error ? h('dd', { style: { color: 'var(--danger)' } }, s.error) : null),
                h('div', { style: { display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' } },
                    h('button', { class: 'btn btn--sm', html: icon('refresh'), on: { click: () => runImport(importer.rescanAll, 'Reescaneo').then(() => router.refresh()) } }, 'Reescanear'),
                    h('button', { class: 'btn btn--sm btn--danger', html: icon('trash'), on: { click: async () => {
                        const also = await confirmDialog('Quitar fuente', '¿Mover también sus pistas a la papelera de la biblioteca? (Cancelar = mantener las pistas)', { ok: 'Sí, quitar pistas' });
                        await importer.removeSource(s.id, { removeTracks: also });
                        router.refresh();
                    } } }, 'Quitar fuente'))));
        }
    } else if (tab === 'folders') {
        const groups = library.folders();
        body.appendChild(h('div', { class: 'linklist' }, groups.map(g => h('button', { class: 'linkrow', on: { click: () => router.go('group', { type: 'folder', key: g.key }) } },
            h('span', { html: icon('folder') }), h('div', {}, h('div', { class: 'linkrow__title', style: { textTransform: 'none' } }, g.name), h('div', { class: 'linkrow__desc' }, `${g.tracks.length} elementos`)),
            h('span', { class: 'linkrow__go', html: icon('more'), on: { click: e => { e.stopPropagation(); excludeFolder(g.name); } } })))));
    } else if (tab === 'excluded') {
        const ex = settings.get('library.excluded') || [];
        body.append(
            h('p', { class: 'muted', style: { fontSize: 'var(--fs-s)' } }, 'Las carpetas excluidas no se indexan en importaciones ni reescaneos. Usa rutas relativas como “Music/WhatsApp” o “Ringtones”.'),
            h('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } },
                h('button', { class: 'btn btn--sm', html: icon('plus'), on: { click: async () => { const p = await prompt('Excluir carpeta', { placeholder: 'Ej: Music/WhatsApp Audio' }); if (p) excludeFolder(p); } } }, 'Agregar'),
                h('button', { class: 'btn btn--sm', on: { click: async () => { const n = await importer.applyExclusions(); toast(`${n} pistas movidas a la papelera`); } } }, 'Aplicar a la biblioteca')),
            ex.length ? h('div', { class: 'linklist' }, ex.map(p => h('div', { class: 'linkrow' }, h('span', { html: icon('folder') }), h('div', { class: 'linkrow__title', style: { textTransform: 'none' } }, p),
                h('button', { class: 'icon-btn', html: icon('close'), 'aria-label': 'Quitar', on: { click: () => { settings.set('library.excluded', ex.filter(x => x !== p)); router.refresh(); } } }))))
                : stateBox({ icon: 'folder', title: 'Sin exclusiones' }));
    } else if (tab === 'missing') {
        const list = library.missing();
        body.append(h('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' } },
            h('button', { class: 'btn btn--sm', html: icon('shield'), on: { click: () => runImport(importer.verifyLibrary, 'Verificación').then(() => router.refresh()) } }, 'Verificar de nuevo'),
            list.length ? h('button', { class: 'btn btn--sm', html: icon('folder'), on: { click: () => runImport(importer.importFolder, 'Reubicar').then(() => router.refresh()) } }, 'Reubicar (elegir carpeta)') : null,
            list.length ? h('button', { class: 'btn btn--sm btn--danger', html: icon('trash'), on: { click: async () => { await library.remove(list.map(t => t.id)); router.refresh(); } } }, 'Mover todos a la papelera') : null));
        if (!list.length) body.appendChild(stateBox({ icon: 'check', title: 'Todo accesible', text: 'No hay archivos inaccesibles en la biblioteca.' }));
        else { const tl = trackList({ tracks: list, context: 'library' }); body.appendChild(h('div', { class: 'libbody' }, tl.el)); cleanup = () => tl.destroy(); }
    } else if (tab === 'trash') {
        const list = library.removed();
        body.append(h('p', { class: 'muted', style: { fontSize: 'var(--fs-s)' } }, 'Elementos quitados de la biblioteca. Los archivos siguen en el dispositivo: puedes recuperarlos aquí.'),
            h('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } },
                list.length ? h('button', { class: 'btn btn--sm btn--primary', html: icon('refresh'), on: { click: async () => { await library.restore(list.map(t => t.id)); toast(`${list.length} recuperados`); router.refresh(); } } }, 'Recuperar todo') : null,
                list.length ? h('button', { class: 'btn btn--sm btn--danger', html: icon('trash'), on: { click: async () => {
                    if (await confirmDialog('Vaciar papelera', `Se olvidarán ${list.length} registros (playcount, favoritos). Los archivos del dispositivo NO se borran.`, { ok: 'Vaciar', danger: true })) { await library.purge(list.map(t => t.id)); router.refresh(); }
                } } }, 'Vaciar') : null));
        if (!list.length) body.appendChild(stateBox({ icon: 'trash', title: 'Papelera vacía' }));
        else body.appendChild(h('div', { class: 'list-static' }, list.slice(0, 500).map(t => h('div', { class: 'row is-static' },
            h('div', { class: 'row__num', html: icon('note') }), h('div', { class: 'row__main' }, h('div', { class: 'row__title' }, t.title), h('div', { class: 'row__sub' }, `${t.artist || ''} · ${t.removedReason === 'excluded' ? 'excluido' : 'quitado'} ${fmtDate(t.removedAt)}`)),
            h('span'), h('button', { class: 'btn btn--sm', on: { click: async () => { await library.restore([t.id]); router.refresh(); } } }, 'Recuperar')))));
    } else if (tab === 'dups') {
        const groups = library.duplicates();
        if (!groups.length) body.appendChild(stateBox({ icon: 'check', title: 'Sin duplicados', text: 'Se comparan título, artista y duración.' }));
        for (const g of groups.slice(0, 200)) {
            body.appendChild(h('div', { class: 'panel' }, h('div', { class: 'panel__h' }, `${g[0].title} — ${g[0].artist || '?'}`),
                g.map(t => h('div', { class: 'row is-static' }, h('div', { class: 'row__num' }, (t.ext || '').toUpperCase()),
                    h('div', { class: 'row__main' }, h('div', { class: 'row__title' }, t.name), h('div', { class: 'row__sub' }, `${t.folder} · ${fmtBytes(t.size)} · ${t.bitrate ? Math.round(t.bitrate / 1000) + 'k' : ''}`)),
                    h('span'), h('button', { class: 'btn btn--sm', on: { click: async () => { await library.remove([t.id]); router.refresh(); } } }, 'Quitar')))));
        }
    }
    return () => cleanup && cleanup();
}

function excludeFolder(path) {
    const ex = settings.get('library.excluded') || [];
    if (!ex.includes(path)) settings.set('library.excluded', [...ex, path]);
    toast(`Carpeta excluida: ${path}`);
}
