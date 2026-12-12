/**
 * Small form helpers shared by settings-type views.
 */
import { h, icon, paintRange } from '../core/dom.js';
import { native } from '../native/bridge.js';
import { toast } from '../components/ui.js';
import { settings } from '../core/settings.js';

/** Saves text through the system "create document" dialog (Android) or a download (browser). */
export async function saveText(name, mime, text) {
    const safe = String(name).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120);
    try {
        await native.saveText(safe, mime, text);
        toast('Archivo guardado');
    } catch (e) {
        if (String(e) !== 'CANCELLED') toast('No se pudo guardar: ' + (e.message || e), { error: true });
    }
}

/** Picks one file and returns its text (or null if cancelled). */
export async function pickText(mimes = ['application/json', 'text/plain', '*/*'], maxBytes = 1024 * 1024) {
    try {
        const files = await native.pickFiles(mimes, false);
        if (!files || !files.length) return null;
        return { text: await native.readText(files[0].uri, maxBytes), name: files[0].name || '' };
    } catch (e) {
        if (String(e) === 'CANCELLED') return null;
        throw e;
    }
}

export function switchRow(title, desc, checked, onChange) {
    const input = h('input', { type: 'checkbox', checked: !!checked, on: { change: () => onChange(input.checked) } });
    return h('label', { class: 'switch' }, h('div', { class: 'switch__text' }, h('div', { class: 'switch__title' }, title), desc ? h('div', { class: 'switch__desc' }, desc) : null), input, h('span', { class: 'switch__ui' }));
}

/** Binds a switch directly to a settings key. */
export const settingSwitch = (key, title, desc, after) => switchRow(title, desc, settings.get(key), v => { settings.set(key, v); after && after(v); });

export function rangeRow(label, { min = 0, max = 1, step = 0.01, value = 0, format = v => v, onInput, onChange }) {
    const out = h('span', { class: 'label' }, format(value));
    const input = h('input', { class: 'range', type: 'range', min, max, step, value });
    paintRange(input);
    input.addEventListener('input', () => { paintRange(input); out.textContent = format(+input.value); onInput && onInput(+input.value); });
    input.addEventListener('change', () => onChange && onChange(+input.value));
    return h('div', { class: 'field' }, h('div', { class: 'field__label', style: { display: 'flex', justifyContent: 'space-between' } }, h('span', {}, label), out), input);
}

export function segmented(options, value, onChange) {
    const wrap = h('div', { class: 'seg', role: 'tablist' });
    const draw = v => {
        wrap.innerHTML = '';
        for (const [k, label] of options) wrap.appendChild(h('button', { class: k === v ? 'is-active' : '', role: 'tab', on: { click: () => { draw(k); onChange(k); } } }, label));
    };
    draw(value);
    return wrap;
}

export function selectRow(label, options, value, onChange) {
    const sel = h('select', { class: 'select', on: { change: () => onChange(sel.value) } }, options.map(([k, l]) => h('option', { value: k, selected: String(k) === String(value) }, l)));
    return h('div', { class: 'field' }, h('div', { class: 'field__label' }, label), sel);
}

export function section(title, ...children) {
    return h('div', { class: 'panel', style: { marginBottom: '14px' } }, title ? h('div', { class: 'panel__h' }, title) : null, ...children);
}

export function linkRow(ic, title, desc, onClick) {
    return h('button', { class: 'linkrow', on: { click: onClick } }, h('span', { html: icon(ic) }),
        h('div', {}, h('div', { class: 'linkrow__title' }, title), desc ? h('div', { class: 'linkrow__desc' }, desc) : null),
        h('span', { class: 'linkrow__go', html: icon('chevron') }));
}
