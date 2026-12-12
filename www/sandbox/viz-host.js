/*
 * BXC Visualizer SDK — sandbox runtime (API 1).
 * The plugin source receives one argument, `bxc`, and must call
 * bxc.register({ init(ctx, env), render(ctx, frame, env, state), resize(env, state), destroy(state) }).
 */
(function () {
    'use strict';
    var canvas = document.getElementById('c');
    var ctx = canvas.getContext('2d');
    var def = null, state = {}, settings = {}, theme = {}, busy = false;

    function fail(e) {
        parent.postMessage({ type: 'error', message: String((e && e.message) || e) }, '*');
    }

    function fit() {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; return true; }
        return false;
    }

    function envFrom(extra) {
        var e = { w: canvas.width, h: canvas.height, dpr: Math.min(window.devicePixelRatio || 1, 2), time: performance.now() / 1000, settings: settings };
        for (var k in theme) e[k] = theme[k];
        if (extra) for (var j in extra) e[j] = extra[j];
        return e;
    }

    var bxc = Object.freeze({
        api: 1,
        register: function (d) {
            if (!d || typeof d.render !== 'function') throw new Error('register() necesita render()');
            def = d;
        },
        util: Object.freeze({
            TAU: Math.PI * 2,
            clamp: function (v, a, b) { return Math.max(a, Math.min(b, v)); },
            avg: function (arr, a, b) { var s = 0; for (var i = a; i < b; i++) s += arr[i]; return s / Math.max(1, b - a); }
        })
    });

    window.addEventListener('message', function (ev) {
        var m = ev.data || {};
        try {
            if (m.type === 'load') {
                settings = m.settings || {};
                theme = m.theme || {};
                // eslint-disable-next-line no-new-func
                new Function('bxc', '"use strict";\n' + m.code)(bxc);
                if (!def) throw new Error('El plugin no llamó a bxc.register()');
                fit();
                state = (def.init && def.init(ctx, envFrom())) || {};
                parent.postMessage({ type: 'ready' }, '*');
            } else if (m.type === 'frame' && def && !busy) {
                busy = true;
                if (m.env) { settings = m.env.settings || settings; theme = { color: m.env.color, dim: m.env.dim, bg: m.env.bg, accent: m.env.accent }; }
                if (fit() && def.resize) def.resize(envFrom(), state);
                def.render(ctx, m.frame, envFrom({ playing: m.env && m.env.playing }), state);
                busy = false;
            }
        } catch (e) {
            busy = false;
            fail(e);
        }
    });
})();
