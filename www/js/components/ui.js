/**
 * UI primitives: toasts, modals, confirm/prompt, action sheets, empty/loading/permission states.
 */
import { h, icon } from '../core/dom.js';
import { bus } from '../core/bus.js';

const overlays = [];

export function toast(text, { error = false, ms = 3200 } = {}) {
    const root = document.getElementById('toast-root');
    const el = h('div', { class: 'toast' + (error ? ' toast--error' : ''), role: 'status' }, text);
    root.appendChild(el);
    while (root.children.length > 3) root.firstChild.remove();
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, ms);
}
bus.on('toast', t => toast(t.text, t));

function mountOverlay(el, onClose) {
    const rec = { el, onClose };
    overlays.push(rec);
    document.getElementById('overlay-root').appendChild(el);
    el.addEventListener('click', e => { if (e.target === el) closeOverlay(rec); });
    return rec;
}

function closeOverlay(rec, value) {
    const i = overlays.indexOf(rec);
    if (i < 0) return;
    overlays.splice(i, 1);
    rec.el.remove();
    rec.onClose && rec.onClose(value);
}

/** Closes the top-most overlay (Android back button). */
export function closeTop() {
    const rec = overlays[overlays.length - 1];
    if (!rec) return false;
    closeOverlay(rec, undefined);
    return true;
}

export function modal({ title, body, actions = [{ label: 'OK', value: true, primary: true }], wide = false }) {
    return new Promise(resolve => {
        let rec;
        const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', style: wide ? { width: 'min(760px, 100%)' } : null },
            title ? h('h2', { class: 'modal__title' }, title) : null,
            typeof body === 'string' ? h('div', { class: 'modal__body' }, body) : h('div', { class: 'modal__body' }, body),
            h('div', { class: 'modal__actions' }, actions.map(a => h('button', {
                class: 'btn' + (a.primary ? ' btn--primary' : '') + (a.danger ? ' btn--danger' : ''),
                on: { click: () => closeOverlay(rec, typeof a.value === 'function' ? a.value() : a.value) }
            }, a.label)))
        );
        rec = mountOverlay(h('div', { class: 'overlay' }, box), v => resolve(v));
        setTimeout(() => box.querySelector('input, select, textarea, .btn--primary')?.focus(), 50);
    });
}

export function confirmDialog(title, text, { ok = 'Aceptar', danger = false } = {}) {
    return modal({ title, body: text, actions: [{ label: 'Cancelar', value: false }, { label: ok, value: true, primary: !danger, danger }] }).then(v => !!v);
}

export function prompt(title, { value = '', placeholder = '', label = '' } = {}) {
    const input = h('input', { class: 'input', value, placeholder, maxlength: 120 });
    const body = h('div', {}, label ? h('div', { class: 'field__label' }, label) : null, input);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); body.closest('.modal').querySelector('.btn--primary').click(); } });
    return modal({ title, body, actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, value: () => input.value.trim() || null }] });
}

/** Bottom action sheet. items: [{icon, label, onClick, danger}] */
export function sheet({ title, sub, items }) {
    let rec;
    const el = h('div', { class: 'sheet', role: 'menu' },
        title ? h('div', { class: 'sheet__h' }, h('div', { class: 'sheet__title' }, title), sub ? h('div', { class: 'sheet__sub' }, sub) : null) : null,
        items.filter(Boolean).map(it => h('button', {
            class: 'sheet__item' + (it.danger ? ' sheet__item--danger' : ''), role: 'menuitem',
            html: icon(it.icon || 'chevron'),
            on: { click: () => { closeOverlay(rec); setTimeout(() => it.onClick && it.onClick(), 0); } }
        }, it.label))
    );
    rec = mountOverlay(h('div', { class: 'overlay overlay--sheet' }, el));
}

export function stateBox({ icon: ic = 'info', title, text, actions = [] }) {
    return h('div', { class: 'state' },
        h('div', { class: 'state__icon brackets', html: icon(ic) }),
        h('div', { class: 'state__title' }, title),
        text ? h('div', { class: 'state__text' }, text) : null,
        actions.length ? h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' } },
            actions.map(a => h('button', { class: 'btn' + (a.primary ? ' btn--primary' : ''), on: { click: a.onClick } }, a.label))) : null
    );
}

export function loadingBox(text = 'Cargando…') {
    return h('div', { class: 'state' }, h('div', { class: 'spinner' }), h('div', { class: 'label' }, text));
}

export function noPermissionBox(onRetry, onSettings) {
    return stateBox({
        icon: 'shield', title: 'Permiso requerido',
        text: 'BXC-MediaPlayer necesita acceso a tus archivos de audio y video para indexarlos. También puedes elegir archivos o carpetas sin dar este permiso.',
        actions: [{ label: 'Conceder permiso', primary: true, onClick: onRetry }, { label: 'Abrir ajustes', onClick: onSettings }]
    });
}

export function pageHeader(title, sub, actions = []) {
    return h('div', { class: 'page-h' },
        h('div', {}, sub ? h('div', { class: 'page-h__sub' }, sub) : null, h('h1', { class: 'page-h__title glitch', 'data-text': title }, title)),
        actions.length ? h('div', { class: 'page-h__actions' }, actions) : null
    );
}

export function backButton(onClick) {
    return h('button', { class: 'icon-btn', 'aria-label': 'Volver', html: icon('back'), on: { click: onClick } });
}

export function readFileText(pickFn, native) {
    return pickFn().then(items => {
        if (!items || !items.length) throw new Error('CANCELLED');
        return native.readText(items[0].uri, 512 * 1024);
    });
}
