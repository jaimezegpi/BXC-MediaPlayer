/** Error / event log kept in memory (and the last 200 entries in localStorage) for Diagnostics. */
const KEY = 'bxc.log';
const MAX = 200;
let entries = [];
try { entries = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { entries = []; }

function push(level, msg, data) {
    const e = { t: Date.now(), level, msg: String(msg).slice(0, 500) };
    if (data !== undefined) {
        try { e.data = typeof data === 'string' ? data.slice(0, 800) : JSON.stringify(data).slice(0, 800); } catch { /* ignore */ }
    }
    entries.push(e);
    if (entries.length > MAX) entries = entries.slice(-MAX);
    persist();
    return e;
}

let saveT;
function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch { /* quota */ } }, 500);
}

export const log = {
    info: (m, d) => push('i', m, d),
    warn: (m, d) => push('w', m, d),
    error: (m, d) => push('e', m, d),
    all: () => entries.slice(),
    clear() { entries = []; persist(); }
};

window.addEventListener('error', e => log.error(e.message, `${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', e => log.error('Promise: ' + (e.reason?.message || e.reason)));
