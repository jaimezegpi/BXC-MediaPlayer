/**
 * ABOUT, CREDITS, APP INFO, UPDATES, DIAGNOSTICS, PERMISSIONS, ONBOARDING, MORE and ERROR views.
 * BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
 */
import { h, icon, fmtDate, fmtBytes } from '../core/dom.js';
import { router } from '../core/router.js';
import { settings } from '../core/settings.js';
import { native } from '../native/bridge.js';
import { library } from '../library/library.js';
import { log } from '../core/log.js';
import { updater, REPO_URL } from '../integrations/updater.js';
import { ensureMediaPermission, importMediaStore } from '../library/importer.js';
import { pageHeader, toast, stateBox, modal } from '../components/ui.js';
import { section, linkRow, saveText, settingSwitch } from './shared.js';

const AUTHOR = 'BXC Jaime A. Zegpi B.';

export const logoSvg = (cls = 'about__logo') => h('div', { class: cls, html: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M8 30V8h22M90 8h22v22M8 90v22h22M112 90v22H90" stroke-linecap="square"/><circle cx="60" cy="60" r="34" stroke-opacity=".35" stroke-width="1.2"/><path d="M50 42v36l30-18z" fill="currentColor" stroke="none"/><path d="M28 60h8M84 60h8" stroke-opacity=".6"/></svg>` });

export async function renderAbout(root) {
    const info = await native.appInfo().catch(() => ({}));
    root.append(
        h('div', { class: 'about' },
            logoSvg(),
            h('div', { class: 'about__name glow' }, '[ BXC-MediaPlayer ]'),
            h('div', { class: 'about__by' }, 'Creado por ' + AUTHOR),
            h('div', { class: 'label' }, `Versión ${info.version || '—'}`)),
        h('div', { class: 'linklist' },
            linkRow('star', 'Créditos', 'Autoría, componentes de código abierto y licencias', () => router.go('credits')),
            linkRow('info', 'Información de la app', 'Versión, paquete, dispositivo', () => router.go('appinfo')),
            linkRow('download', 'Actualizaciones', 'GitHub Releases', () => router.go('updates')),
            linkRow('shield', 'Privacidad y permisos', 'Sin recolección de datos, sin anuncios', () => router.go('permissions')),
            linkRow('globe', 'Repositorio', REPO_URL.replace('https://', ''), () => native.openUrl(REPO_URL))));
}

export function renderCredits(root) {
    root.append(pageHeader('Créditos', 'Credits'),
        section('Autoría', h('p', { style: { margin: 0 } }, 'BXC-MediaPlayer'), h('p', { class: 'glow', style: { margin: '6px 0 0' } }, 'Creado por ' + AUTHOR),
            h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'Diseño, arquitectura, interfaz BXC y desarrollo.')),
        section('Componentes de código abierto (usados, no autores de la app)', h('dl', { class: 'kv' },
            h('dt', {}, 'Apache Cordova'), h('dd', {}, 'Contenedor de la aplicación · Apache-2.0'),
            h('dt', {}, 'AndroidX Media3'), h('dd', {}, 'ExoPlayer, MediaSession · Apache-2.0'),
            h('dt', {}, 'AndroidX Core/WebKit'), h('dd', {}, 'Apache-2.0'),
            h('dt', {}, 'JetBrains Mono'), h('dd', {}, 'Tipografía · SIL OFL 1.1'),
            h('dt', {}, 'IBM Plex Mono'), h('dd', {}, 'Tipografía · SIL OFL 1.1'),
            h('dt', {}, 'Space Mono'), h('dd', {}, 'Tipografía · SIL OFL 1.1'),
            h('dt', {}, 'Share Tech Mono'), h('dd', {}, 'Tipografía · SIL OFL 1.1'))),
        h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'Los textos completos de las licencias de las tipografías están en assets/fonts/ dentro de la app y del código fuente.'));
}

export async function renderAppInfo(root) {
    const i = await native.appInfo().catch(() => ({}));
    const st = library.stats();
    root.append(pageHeader('Información', 'App info'),
        section('Aplicación', h('dl', { class: 'kv' },
            h('dt', {}, 'Nombre'), h('dd', {}, 'BXC-MediaPlayer'),
            h('dt', {}, 'Autor'), h('dd', {}, AUTHOR),
            h('dt', {}, 'Versión'), h('dd', {}, `${i.version || '—'} (${i.versionCode ?? '—'})`),
            h('dt', {}, 'Paquete'), h('dd', {}, i.package || '—'),
            h('dt', {}, 'Instalada'), h('dd', {}, i.installed ? fmtDate(i.installed) : '—'),
            h('dt', {}, 'Motor'), h('dd', {}, native.isNative ? 'Nativo (Media3 ExoPlayer)' : 'Web (vista previa en navegador)'))),
        section('Dispositivo', h('dl', { class: 'kv' },
            h('dt', {}, 'Equipo'), h('dd', {}, i.device || '—'),
            h('dt', {}, 'Android'), h('dd', {}, `${i.android || '—'} (API ${i.sdk || '—'})`))),
        section('Biblioteca', h('dl', { class: 'kv' },
            h('dt', {}, 'Canciones'), h('dd', {}, String(st.tracks)), h('dt', {}, 'Videos'), h('dd', {}, String(st.videos)),
            h('dt', {}, 'Álbumes'), h('dd', {}, String(st.albums)), h('dt', {}, 'Artistas'), h('dd', {}, String(st.artists)),
            h('dt', {}, 'Tamaño'), h('dd', {}, fmtBytes(st.bytes)))));
}

export async function renderUpdates(root) {
    const box = h('div');
    const info = await native.appInfo().catch(() => ({}));
    root.append(pageHeader('Actualizaciones', 'GitHub Releases'),
        section('Versión instalada', h('div', { class: 'label' }, info.version || '—'), h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, `Fuente: ${REPO_URL}/releases`)),
        box,
        section('Opciones', settingSwitch('updates.auto', 'Buscar actualizaciones automáticamente', 'Una vez al día, al abrir la app (solo consulta la API pública de GitHub)')));
    const check = async () => {
        box.replaceChildren(h('div', { class: 'state' }, h('div', { class: 'spinner' }), h('div', { class: 'label' }, 'Consultando GitHub…')));
        try {
            const r = await updater.check();
            box.replaceChildren(r.available ? section('Nueva versión disponible',
                h('div', { class: 'glow' }, `${r.name || 'v' + r.latest}`),
                h('div', { class: 'label' }, `${fmtBytes(r.size)} · ${r.published ? fmtDate(Date.parse(r.published)) : ''}`),
                r.notes ? h('pre', { class: 'codebox', style: { maxHeight: '220px', overflow: 'auto' } }, r.notes) : null,
                h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' } },
                    h('button', { class: 'btn btn--primary', html: icon('download'), on: { click: () => install(r) } }, 'Descargar e instalar'),
                    h('button', { class: 'btn', on: { click: () => { settings.set('updates.skipped', r.latest); toast('Se omitirá esta versión'); } } }, 'Omitir esta versión')))
                : stateBox({ icon: 'check', title: 'Estás al día', text: r.note || `Última versión publicada: ${r.latest || '—'}`, actions: [{ label: 'Buscar de nuevo', onClick: check }] }));
        } catch (e) {
            box.replaceChildren(stateBox({ icon: 'alert', title: 'No se pudo consultar', text: e.message + ' — revisa la conexión a internet.', actions: [{ label: 'Reintentar', primary: true, onClick: check }] }));
        }
    };
    check();
}

export function install(r) {
    const status = h('div', { class: 'label' }, 'Preparando descarga…');
    modal({ title: 'Actualizando', body: h('div', {}, status, h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, 'Se descarga el APK firmado desde GitHub Releases y se abre el instalador de Android. Si es la primera vez, Android pedirá permitir “Instalar apps desconocidas” para BXC-MediaPlayer.')), actions: [{ label: 'Cerrar', value: true }] });
    updater.install(r, s => {
        const map = { DOWNLOADING: 'Descargando desde GitHub… (progreso en la notificación del sistema)', INSTALLING: 'Descarga completa: abriendo el instalador de Android…', OPENED: 'Abierto en el navegador' };
        status.textContent = typeof s === 'object' ? `Descargando… ${s.progress ?? ''}%` : (map[s] || String(s));
    }, e => { status.textContent = e === 'DOWNLOAD_FAILED' ? 'La descarga falló. Revisa la conexión y reintenta.' : 'Error: ' + e; });
}

export async function renderDiagnostics(root) {
    const d = await native.diagnostics().catch(e => ({ error: String(e) }));
    const logBox = h('div', { class: 'log' });
    const drawLog = () => {
        const entries = log.all().slice().reverse();
        logBox.replaceChildren(...(entries.length ? entries.map(e => h('div', { class: e.level }, `${new Date(e.t).toLocaleString()} [${e.level.toUpperCase()}] ${e.msg}${e.data ? '\n   ' + e.data : ''}`)) : [h('div', { class: 'dim' }, 'Sin eventos registrados.')]));
    };
    drawLog();
    const p = d.permissions || {};
    const yn = v => v ? 'Sí' : 'No';
    root.append(pageHeader('Diagnóstico', 'Diagnostics', [
        h('button', { class: 'btn btn--sm', html: icon('export'), on: { click: () => saveText('BXC-MediaPlayer-diagnostico.json', 'application/json', JSON.stringify({ diagnostics: d, log: log.all(), stats: library.stats() }, null, 2)) } }, 'Exportar'),
        h('button', { class: 'btn btn--sm', html: icon('trash'), on: { click: () => { log.clear(); drawLog(); } } }, 'Limpiar registro')
    ]),
    section('Motor', h('dl', { class: 'kv' },
        h('dt', {}, 'Motor'), h('dd', {}, d.engine === 'web' ? 'Web (navegador)' : 'Nativo Media3'),
        h('dt', {}, 'Servicio'), h('dd', {}, d.serviceRunning ? 'En ejecución' : 'Detenido'),
        h('dt', {}, 'URIs persistidas'), h('dd', {}, String(d.persistedUris ?? '—')),
        h('dt', {}, 'Versión'), h('dd', {}, `${d.version || '—'} · Android ${d.android || '—'} (API ${d.sdk || '—'})`),
        d.error ? h('dt', {}, 'Error') : null, d.error ? h('dd', {}, d.error) : null)),
    section('Permisos', h('dl', { class: 'kv' },
        h('dt', {}, 'Multimedia'), h('dd', {}, yn(p.media)),
        h('dt', {}, 'Notificaciones'), h('dd', {}, yn(p.notifications)),
        h('dt', {}, 'Sin restricción de batería'), h('dd', {}, yn(p.batteryUnrestricted)),
        h('dt', {}, 'Instalar actualizaciones'), h('dd', {}, yn(p.installPackages)))),
    section('Códecs del dispositivo',
        h('div', { class: 'label' }, 'Audio'), h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, (d.audioDecoders || []).join(', ') || '—'),
        h('div', { class: 'label' }, 'Video'), h('p', { class: 'dim', style: { fontSize: 'var(--fs-xs)' } }, (d.videoDecoders || []).join(', ') || '—')),
    section('Registro de errores y eventos', logBox));
}

export async function renderPermissions(root) {
    const box = h('div');
    const draw = async () => {
        const p = await native.checkPermissions().catch(() => ({}));
        const row = (ok, title, why, action) => h('div', { class: 'linkrow' }, h('span', { html: icon(ok ? 'check' : 'alert') }),
            h('div', {}, h('div', { class: 'linkrow__title' }, title), h('div', { class: 'linkrow__desc' }, why)), action && !ok ? h('button', { class: 'btn btn--sm', on: { click: action } }, 'Conceder') : h('span'));
        box.replaceChildren(h('div', { class: 'linklist' },
            row(p.media, 'Audio y video', 'Leer tu música y videos para indexarlos (READ_MEDIA_AUDIO/VIDEO). Opcional: también puedes elegir archivos/carpetas con el selector del sistema.', async () => { await native.requestPermissions('media'); draw(); }),
            row(p.notifications, 'Notificaciones', 'Mostrar los controles de reproducción en la notificación (Android 13+).', async () => { await native.requestPermissions('notifications'); draw(); }),
            row(p.batteryUnrestricted, 'Sin optimización de batería (opcional)', 'Evita que algunos fabricantes detengan la reproducción en segundo plano.', () => native.batterySettings()),
            row(p.installPackages, 'Instalar actualizaciones (opcional)', 'Solo se usa para instalar nuevas versiones descargadas desde GitHub Releases.', () => native.appSettings())));
    };
    await draw();
    root.append(pageHeader('Privacidad y permisos', 'Privacy'), box,
        section('Privacidad', h('ul', { style: { margin: 0, paddingLeft: '18px', lineHeight: 1.8, fontSize: 'var(--fs-s)' } },
            h('li', {}, 'Todo se procesa en el dispositivo. La biblioteca, playlists y ajustes se guardan localmente.'),
            h('li', {}, 'Sin recolección de datos, sin analítica, sin anuncios ni rastreadores.'),
            h('li', {}, 'Tus archivos multimedia nunca se suben a ningún servidor.'),
            h('li', {}, 'Única conexión de red: consulta opcional de versiones en api.github.com y descarga del APK desde GitHub Releases.'),
            h('li', {}, 'El visualizador analiza el audio que reproduce la app (no usa el micrófono).'))),
        h('button', { class: 'btn btn--sm', html: icon('settings'), on: { click: () => native.appSettings() } }, 'Ajustes del sistema para esta app'));
    const onResume = () => draw();
    document.addEventListener('resume', onResume);
    return () => document.removeEventListener('resume', onResume);
}

export function renderOnboarding(root) {
    let step = 0;
    const steps = [
        { title: 'BXC-MediaPlayer', text: 'Reproductor de música y video local con interfaz BXC, visualizadores en tiempo real, ecualizador y reproducción en segundo plano. Creado por ' + AUTHOR + '.' },
        { title: 'Privado y local', text: 'Tus archivos no salen del dispositivo. Sin anuncios, sin rastreadores, sin cuentas.' },
        { title: 'Tu biblioteca', text: 'Concede acceso a audio y video para indexar el dispositivo, o elige archivos y carpetas manualmente (incluye tarjetas SD, USB y proveedores como Drive).', action: true },
        { title: 'Listo', text: 'Agrega widgets en tu pantalla de inicio, cambia el tema en Apariencia y explora los 15 visualizadores.' }
    ];
    const finish = target => { settings.set('onboarded', true); document.body.classList.remove('is-onboarding'); router.go(target || 'home', {}, { replace: true }); };
    document.body.classList.add('is-onboarding');
    const draw = () => {
        const s = steps[step];
        root.replaceChildren(h('div', { class: 'onb' },
            logoSvg('onb__logo'),
            h('div', { class: 'onb__step' }, `${String(step + 1).padStart(2, '0')} / ${String(steps.length).padStart(2, '0')}`),
            h('h1', { class: 'onb__title glow' }, s.title),
            h('div', { class: 'onb__text' }, s.text),
            s.action ? h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' } },
                h('button', { class: 'btn btn--primary', html: icon('shield'), on: { click: async () => {
                    await native.requestPermissions('notifications').catch(() => {});
                    if (await ensureMediaPermission()) { importMediaStore(['audio', 'video']).catch(() => {}); toast('Indexando el dispositivo en segundo plano…'); step++; draw(); }
                    else toast('Permiso no concedido: puedes importar manualmente cuando quieras');
                } } }, 'Escanear dispositivo'),
                h('button', { class: 'btn', on: { click: () => finish('import') } }, 'Elegir archivos/carpetas')) : null,
            h('div', { class: 'onb__dots' }, steps.map((_, i) => h('i', { class: i === step ? 'is-on' : '' }))),
            h('div', { style: { display: 'flex', gap: '10px' } },
                step < steps.length - 1 ? h('button', { class: 'btn btn--ghost', on: { click: () => finish() } }, 'Omitir') : null,
                h('button', { class: 'btn' + (s.action ? '' : ' btn--primary'), on: { click: () => { if (step < steps.length - 1) { step++; draw(); } else finish(); } } }, step < steps.length - 1 ? 'Siguiente' : 'Comenzar'))));
    };
    draw();
    return () => document.body.classList.remove('is-onboarding');
}

export function renderMore(root) {
    root.append(pageHeader('Más', 'More'),
        h('div', { class: 'linklist' },
            linkRow('home', 'Dashboard', 'Resumen y accesos rápidos', () => router.go('home')),
            linkRow('search', 'Buscar', 'Búsqueda global', () => router.go('search')),
            linkRow('queue', 'Cola', 'Reordenar lo que sigue', () => router.go('queue')),
            linkRow('layers', 'Playlists', 'Manuales, inteligentes y automáticas', () => router.go('playlists')),
            linkRow('disc', 'Álbumes', null, () => router.go('library', { tab: 'albums' })),
            linkRow('user', 'Artistas', null, () => router.go('library', { tab: 'artists' })),
            linkRow('wave', 'Géneros', null, () => router.go('library', { tab: 'genres' })),
            linkRow('folder', 'Carpetas', null, () => router.go('library', { tab: 'folders' })),
            linkRow('mic', 'Podcasts', null, () => router.go('library', { tab: 'podcasts' })),
            linkRow('book', 'Audiolibros', null, () => router.go('library', { tab: 'audiobooks' })),
            linkRow('clock', 'Historial', null, () => router.go('history')),
            linkRow('import', 'Importar', 'Archivos, carpetas, dispositivo', () => router.go('import')),
            linkRow('viz', 'Visualizer', null, () => router.go('visualizer')),
            linkRow('eq', 'Equalizer', null, () => router.go('equalizer')),
            linkRow('settings', 'Settings', null, () => router.go('settings')),
            linkRow('info', 'Acerca de', 'Creado por ' + AUTHOR, () => router.go('about'))));
}

export function renderError(root, params) {
    root.appendChild(stateBox({
        icon: 'alert', title: 'Algo salió mal',
        text: `No se pudo mostrar “${params.route || 'la vista'}”: ${params.message || 'error desconocido'}. El error quedó en Diagnóstico.`,
        actions: [{ label: 'Volver al inicio', primary: true, onClick: () => router.go('home', {}, { replace: true }) }, { label: 'Diagnóstico', onClick: () => router.go('diagnostics') }]
    }));
}
