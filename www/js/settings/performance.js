/**
 * Performance profiles. Each profile sets frame caps, canvas resolution,
 * animations and background behaviour. CUSTOM keeps the user's values.
 */
import { settings } from '../core/settings.js';

export const PROFILES = {
    eco: { label: 'ECO', desc: 'Máximo ahorro: 15 fps, sin fondos animados ni efectos, resolución reducida.', perf: { fps: 15, vizFps: 15, dpr: 1, animations: false, bgAnimated: false, blur: false, waveform: false } },
    balanced: { label: 'BALANCED', desc: 'Equilibrio entre rendimiento y efectos: 30 fps.', perf: { fps: 30, vizFps: 30, dpr: 1.5, animations: true, bgAnimated: true, blur: true, waveform: true } },
    performance: { label: 'PERFORMANCE', desc: 'Máxima calidad visual: 60 fps a resolución completa.', perf: { fps: 60, vizFps: 60, dpr: 2, animations: true, bgAnimated: true, blur: true, waveform: true } },
    custom: { label: 'CUSTOM', desc: 'Configuración manual de cada parámetro.', perf: null }
};

export function applyProfile(id) {
    settings.set('profile', id);
    const p = PROFILES[id];
    if (p && p.perf) settings.set('perf', { ...p.perf });
    applyPerfClasses();
}

export function applyPerfClasses() {
    const perf = settings.get('perf');
    document.body.classList.toggle('reduce-motion', !perf.animations);
    document.body.classList.toggle('no-blur', !perf.blur);
}

/** Marks the document while the app is in background so CSS animations pause. */
export function initVisibility() {
    const upd = () => document.body.classList.toggle('app-hidden', document.hidden);
    document.addEventListener('visibilitychange', upd);
    upd();
}
