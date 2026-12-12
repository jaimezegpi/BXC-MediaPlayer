/**
 * Generates every PNG icon/splash from res/icon/bxc-icon.svg.
 * Usage: node tools/gen-icons.js   (requires: npm i --no-save @resvg/resvg-js@2)
 * BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
 */
const fs = require('fs');
const path = require('path');
let Resvg;
try { ({ Resvg } = require('@resvg/resvg-js')); }
catch { console.error('Falta @resvg/resvg-js: ejecuta  npm i --no-save @resvg/resvg-js@2'); process.exit(1); }

const root = path.resolve(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'res/icon/bxc-icon.svg'), 'utf8');
const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

function render(source, size, out) {
    const png = new Resvg(source, { fitTo: { mode: 'width', value: size }, background: 'rgba(0,0,0,0)' }).render().asPng();
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, png);
    console.log('✓', path.relative(root, out), size + 'px');
}

// Foreground for adaptive icons / splash: transparent, content scaled into the safe zone.
const fgSvg = scale => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${inner.replace(/<rect width="512" height="512" fill="#000"\/>/, '').replace(/<rect width="512" height="512" fill="url\(#g\)"\/>/, '')}</g></svg>`;
const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#ffffff" stroke-opacity=".07"/></pattern></defs><rect width="512" height="512" fill="#000"/><rect width="512" height="512" fill="url(#g)"/></svg>`;
const monoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(256 256) scale(0.62) translate(-256 -256)"><g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="square"><path d="M70 150V70h80M442 150V70h-80M70 362v80h80M442 362v80h-80"/></g><path d="M214 176v160l128-80z" fill="#fff"/></g></svg>`;

// Deliverable + store icon
render(svg, 512, path.join(root, 'BXC-MediaPlayer_Icon.png'));
render(svg, 512, path.join(root, 'res/icon/icon-512.png'));
render(svg, 192, path.join(root, 'www/assets/icons/icon-192.png'));

// Legacy launcher icons
const legacy = { ldpi: 36, mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, s] of Object.entries(legacy)) render(svg, s, path.join(root, `res/icon/android/icon-${d}.png`));

// Adaptive icons (108dp canvas; 66dp safe zone → scale 0.6)
const adaptive = { ldpi: 81, mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
for (const [d, s] of Object.entries(adaptive)) {
    render(fgSvg(0.6), s, path.join(root, `res/icon/android/fg-${d}.png`));
    render(bgSvg, s, path.join(root, `res/icon/android/bg-${d}.png`));
    render(monoSvg, s, path.join(root, `res/icon/android/mono-${d}.png`));
}

// Android 12+ splash icon (no background; content inside the 2/3 circle)
render(fgSvg(0.62), 960, path.join(root, 'res/screen/android/splash-icon.png'));
