/**
 * Hash router. Views register with router.register(name, {render, title}).
 * render(root, params) may return a cleanup function, called when leaving.
 * Android back button: overlays → drawer → history → exit.
 */
import { bus } from './bus.js';
import { clear } from './dom.js';
import { log } from './log.js';

const views = new Map();
let current = null;   // { name, params, cleanup }
let root = null;
const stack = [];

function parse(hash) {
    const raw = (hash || '').replace(/^#\/?/, '');
    const [name, qs] = raw.split('?');
    const params = {};
    if (qs) for (const [k, v] of new URLSearchParams(qs)) params[k] = v;
    return { name: name || 'home', params };
}

function toHash(name, params) {
    const qs = new URLSearchParams(params || {}).toString();
    return `#/${name}${qs ? '?' + qs : ''}`;
}

async function show(name, params) {
    const def = views.get(name) || views.get('home');
    if (current?.cleanup) { try { current.cleanup(); } catch (e) { log.error('cleanup ' + current.name, e.message); } }
    clear(root);
    root.classList.toggle('is-flush', !!def.flush);
    root.scrollTop = 0;
    const wrap = document.createElement('div');
    wrap.className = `view view--${name}`;
    root.appendChild(wrap);
    current = { name: views.has(name) ? name : 'home', params, cleanup: null };
    bus.emit('route', { name: current.name, params });
    try {
        const cleanup = await def.render(wrap, params || {});
        if (current && current.name === (views.has(name) ? name : 'home')) current.cleanup = typeof cleanup === 'function' ? cleanup : null;
    } catch (e) {
        log.error(`render ${name}: ${e.message}`, e.stack);
        wrap.innerHTML = '';
        const errView = views.get('error');
        if (errView) errView.render(wrap, { message: e.message, route: name });
    }
}

export const router = {
    register(name, def) { views.set(name, def); },
    has: name => views.has(name),
    start(el, fallback = 'home') {
        root = el;
        window.addEventListener('hashchange', () => {
            const { name, params } = parse(location.hash);
            show(name, params);
        });
        const { name, params } = parse(location.hash || '#/' + fallback);
        stack.push(toHash(name, params));
        show(name, params);
    },
    go(name, params = {}, { replace = false } = {}) {
        const hash = toHash(name, params);
        if (replace) { stack[stack.length - 1] = hash; history.replaceState(null, '', hash); show(name, params); return; }
        if (location.hash === hash) { show(name, params); return; }
        stack.push(hash);
        location.hash = hash;
    },
    back() {
        if (stack.length > 1) {
            stack.pop();
            const prev = stack[stack.length - 1];
            history.replaceState(null, '', prev);
            const { name, params } = parse(prev);
            show(name, params);
            return true;
        }
        if (current && current.name !== 'home') { router.go('home', {}, { replace: true }); return true; }
        return false;
    },
    refresh() { if (current) show(current.name, current.params); },
    get current() { return current; }
};
