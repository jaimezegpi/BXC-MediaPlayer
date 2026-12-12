/** Tiny event bus shared by every module. */
const map = new Map();

export const bus = {
    on(evt, fn) {
        if (!map.has(evt)) map.set(evt, new Set());
        map.get(evt).add(fn);
        return () => map.get(evt)?.delete(fn);
    },
    off(evt, fn) { map.get(evt)?.delete(fn); },
    emit(evt, data) {
        const set = map.get(evt);
        if (!set) return;
        for (const fn of Array.from(set)) {
            try { fn(data); } catch (e) { console.error(`[bus:${evt}]`, e); }
        }
    }
};
