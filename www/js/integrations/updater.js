/**
 * Self-update from GitHub Releases (https://github.com/jaimezegpi/BXC-MediaPlayer).
 * Checks the latest release, compares versions and lets the native side
 * download the signed APK and hand it to the Android package installer.
 * Only release assets of this repository are accepted (validated natively too).
 */
import { native } from '../native/bridge.js';
import { settings } from '../core/settings.js';
import { log } from '../core/log.js';

export const REPO = 'jaimezegpi/BXC-MediaPlayer';
export const REPO_URL = `https://github.com/${REPO}`;

export function cmpVersion(a, b) {
    const pa = String(a).replace(/^v/i, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/i, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1; }
    return 0;
}

export const updater = {
    last: null,
    async check() {
        const info = await native.appInfo();
        const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
        if (res.status === 404) return (this.last = { available: false, current: info.version, latest: null, note: 'Aún no hay releases publicados' });
        if (!res.ok) throw new Error(`GitHub respondió ${res.status}`);
        const rel = await res.json();
        const apk = (rel.assets || []).find(a => /\.apk$/i.test(a.name));
        const latest = String(rel.tag_name || '').replace(/^v/i, '');
        settings.set('updates.lastCheck', Date.now());
        this.last = {
            available: !!apk && cmpVersion(latest, info.version) > 0,
            current: info.version, latest, name: rel.name || rel.tag_name,
            notes: String(rel.body || '').slice(0, 4000), published: rel.published_at,
            apkUrl: apk ? apk.browser_download_url : '', size: apk ? apk.size : 0, htmlUrl: rel.html_url
        };
        return this.last;
    },
    /** Silent daily check on startup. */
    async autoCheck() {
        if (!settings.get('updates.auto')) return null;
        if (Date.now() - (settings.get('updates.lastCheck') || 0) < 24 * 3600 * 1000) return null;
        try {
            const r = await this.check();
            return r.available && settings.get('updates.skipped') !== r.latest ? r : null;
        } catch (e) { log.warn('update check: ' + e.message); return null; }
    },
    install(info, onStatus, onError) {
        native.downloadUpdate(info.apkUrl, onStatus, onError);
    }
};
