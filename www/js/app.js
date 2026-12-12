/**
 * BXC-MediaPlayer — bootstrap.
 * Creado por BXC Jaime A. Zegpi B.
 *
 * Order: bridge → theme → database → library/playlists → visualizers/plugins →
 * player → shell → routes → intents → first view.
 */
import { initBridge, native } from './native/bridge.js';
import { settings } from './core/settings.js';
import { router } from './core/router.js';
import { bus } from './core/bus.js';
import { log } from './core/log.js';
import { db } from './database/db.js';
import { themes } from './themes/themes.js';
import { background } from './themes/background.js';
import { applyPerfClasses, initVisibility } from './settings/performance.js';
import { library } from './library/library.js';
import { playlists } from './playlists/playlists.js';
import { enrich } from './library/importer.js';
import { registerBuiltins } from './visualizers/builtins.js';
import { pluginManager } from './plugins/manager.js';
import { player } from './player/player.js';
import { buildShell, openSidebar, sidebarOpen } from './components/shell.js';
import { closeTop, modal } from './components/ui.js';
import { initIntents } from './integrations/intents.js';
import { updater } from './integrations/updater.js';

import * as home from './views/home.js';
import * as playerView from './views/player.js';
import * as libraryView from './views/library.js';
import * as importView from './views/import.js';
import * as playlistsView from './views/playlists.js';
import * as queueView from './views/queue.js';
import * as searchView from './views/search.js';
import * as vizView from './views/visualizer.js';
import * as eqView from './views/equalizer.js';
import * as settingsView from './views/settings.js';
import * as appearanceView from './views/appearance.js';
import * as pluginsView from './views/plugins.js';
import * as info from './views/info.js';

const bootMsg = t => { const el = document.getElementById('boot-msg'); if (el) el.textContent = t; };

function registerRoutes() {
    const r = (name, render, extra = {}) => router.register(name, { render, ...extra });
    r('home', home.render);
    r('player', playerView.render);
    r('library', libraryView.render);
    r('group', libraryView.renderGroup);
    r('import', importView.render);
    r('sources', importView.renderSources);
    r('playlists', playlistsView.render);
    r('playlist', playlistsView.renderPlaylist);
    r('playlist-edit', playlistsView.renderSmartEditor);
    r('queue', queueView.render);
    r('history', queueView.renderHistory);
    r('search', searchView.render);
    r('visualizer', vizView.render);
    r('viz-select', vizView.renderSelect);
    r('viz-config', vizView.renderConfig);
    r('equalizer', eqView.render);
    r('settings', settingsView.render);
    r('settings-playback', settingsView.renderPlayback);
    r('settings-library', settingsView.renderLibrary);
    r('settings-performance', settingsView.renderPerformance);
    r('settings-storage', settingsView.renderStorage);
    r('settings-integration', settingsView.renderIntegration);
    r('appearance', appearanceView.render);
    r('theme-editor', appearanceView.renderEditor);
    r('backgrounds', appearanceView.renderBackgrounds);
    r('plugins', pluginsView.render);
    r('plugin', pluginsView.renderDetail);
    r('about', info.renderAbout);
    r('credits', info.renderCredits);
    r('appinfo', info.renderAppInfo);
    r('updates', info.renderUpdates);
    r('diagnostics', info.renderDiagnostics);
    r('permissions', info.renderPermissions);
    r('onboarding', info.renderOnboarding, { flush: true });
    r('more', info.renderMore);
    r('error', info.renderError);
}

function handleBack(e) {
    e && e.preventDefault && e.preventDefault();
    if (closeTop()) return;
    if (sidebarOpen()) { openSidebar(false); return; }
    const fs = document.querySelector('.vizstage.is-fullscreen');
    if (fs) { fs.classList.remove('is-fullscreen'); return; }
    if (router.back()) return;
    if (navigator.app && navigator.app.exitApp) {
        // Closing the UI does not stop playback: the native foreground service keeps running.
        navigator.app.exitApp();
    }
}

function initKeys() {
    document.addEventListener('keydown', e => {
        const tag = (e.target.tagName || '').toLowerCase();
        const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
        if (e.key === 'Escape') { handleBack(e); return; }
        if (typing) return;
        if (e.key === ' ' || e.key === 'MediaPlayPause') { e.preventDefault(); player.toggle(); }
        else if (e.key === 'MediaTrackNext' || (e.key === 'ArrowRight' && e.ctrlKey)) player.next();
        else if (e.key === 'MediaTrackPrevious' || (e.key === 'ArrowLeft' && e.ctrlKey)) player.prev();
        else if (e.key === '/' ) { e.preventDefault(); router.go('search'); }
    });
}

async function boot() {
    initBridge();
    themes.apply();
    applyPerfClasses();
    initVisibility();
    background.init();

    bootMsg('OPENING DATABASE…');
    try { await db.open(); } catch (e) { log.error('db.open: ' + e.message); }
    bootMsg('LOADING LIBRARY…');
    await library.load().catch(e => log.error('library.load: ' + e.message));
    await playlists.load().catch(e => log.error('playlists.load: ' + e.message));

    bootMsg('LOADING VISUALIZERS…');
    registerBuiltins();
    await pluginManager.load().catch(e => log.error('plugins.load: ' + e.message));

    bootMsg('CONNECTING PLAYBACK ENGINE…');
    await Promise.race([player.init(), new Promise(r => setTimeout(r, 4000))]).catch(e => log.error('player.init: ' + e.message));

    buildShell();
    registerRoutes();
    initIntents();
    initKeys();
    document.addEventListener('backbutton', handleBack, false);
    document.addEventListener('pause', () => native.setTicks && native.setTicks(false).catch(() => {}));
    document.addEventListener('resume', () => { native.setTicks && native.setTicks(true).catch(() => {}); bus.emit('app:resume'); });

    native.appInfo().then(i => { const el = document.getElementById('appver'); if (el && i.version) el.textContent = 'v' + i.version; }).catch(() => {});

    const app = document.getElementById('app');
    app.hidden = false;
    if (!settings.get('onboarded')) history.replaceState(null, '', '#/onboarding');
    router.start(document.getElementById('main'), player.queue.length ? 'player' : 'home');

    const bootEl = document.getElementById('boot');
    bootEl.classList.add('is-done');
    setTimeout(() => bootEl.remove(), 500);

    // Pending "open with"/share intent delivered before JS was ready.
    native.consumeIntent().then(ev => { if (ev && ev.action) bus.emit('intent', ev); }).catch(() => {});
    // Resume metadata extraction for items imported in a previous session.
    setTimeout(() => enrich().catch(() => {}), 2500);
    // Daily update check (GitHub Releases).
    setTimeout(async () => {
        const r = await updater.autoCheck();
        if (!r) return;
        const go = await modal({ title: 'Actualización disponible', body: `BXC-MediaPlayer ${r.latest} está disponible (instalada: ${r.current}).`, actions: [{ label: 'Más tarde', value: false }, { label: 'Ver', value: true, primary: true }] });
        if (go) router.go('updates');
    }, 6000);
    log.info('BXC-MediaPlayer iniciado · motor ' + (native.isNative ? 'nativo' : 'web'));
}

let started = false;
const start = () => {
    if (started) return;
    started = true;
    boot().catch(e => {
        log.error('boot: ' + e.message, e.stack);
        bootMsg('ERROR: ' + e.message);
    });
};
if (window.cordova) document.addEventListener('deviceready', start, false);
else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
