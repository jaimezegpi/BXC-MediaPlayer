/**
 * Builds BXC-MediaPlayer_Documentation.pdf from the Markdown docs.
 *   npm i --no-save marked@12 && node tools/build-docs-pdf.js
 * Uses Microsoft Edge or Google Chrome in headless mode to print the HTML.
 * BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { marked } = require('marked');

const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const img = f => 'data:image/' + (f.endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(path.join(root, f)).toString('base64');
const version = (read('config.xml').match(/<widget[^>]*\sversion="([^"]+)"/) || [])[1] || '';

const parts = [
    ['Descripción general', 'README.md'],
    ['Guía de compilación', 'BXC-MediaPlayer_Build_Guide.md'],
    ['Arquitectura', 'docs/ARCHITECTURE.md'],
    ['SDK de integración', 'docs/INTEGRATION-SDK.md'],
    ['SDK de visualizadores', 'docs/PLUGIN-SDK.md'],
    ['Permisos y privacidad', 'docs/PERMISSIONS-PRIVACY.md'],
    ['Pruebas y limitaciones', 'docs/TESTING.md'],
    ['Créditos', 'docs/CREDITS.md'],
    ['Historial de cambios', 'CHANGELOG.md']
];

const shots = [
    ['docs/screenshots/desktop-player.jpg', 'Reproductor — escritorio/tablet'],
    ['docs/screenshots/mobile-player.jpg', 'Reproductor — móvil'],
    ['docs/screenshots/desktop-visualizer.jpg', 'Visualizador (Spectrum Analyzer)'],
    ['docs/screenshots/desktop-appearance.jpg', 'Apariencia y temas']
];

const body = parts.map(([title, file]) => {
    const md = read(file).replace(/\]\((?!https?:)[^)]+\.md\)/g, ']');   // drop relative .md links
    return `<section class="chapter"><div class="chap">${title}</div>${marked.parse(md)}</section>`;
}).join('\n');

const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>BXC-MediaPlayer — Documentación</title>
<style>
@page { size: A4; margin: 18mm 16mm; }
body { font-family: 'Segoe UI', Roboto, Arial, sans-serif; color: #111; font-size: 10.5pt; line-height: 1.5; }
code, pre { font-family: Consolas, 'Courier New', monospace; font-size: 8.8pt; }
pre { background: #f3f3f3; border: 1px solid #ddd; padding: 8px 10px; white-space: pre-wrap; word-break: break-word; }
table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 9pt; }
th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #eee; }
h1 { font-size: 18pt; border-bottom: 2px solid #000; padding-bottom: 4px; }
h2 { font-size: 13.5pt; margin-top: 18px; } h3 { font-size: 11.5pt; }
.chapter { page-break-before: always; }
.chap { font-size: 8pt; letter-spacing: .25em; text-transform: uppercase; color: #777; }
.cover { height: 250mm; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; background: #000; color: #fff; margin: -18mm -16mm; padding: 18mm 16mm; }
.cover img { width: 200px; height: 200px; }
.cover h1 { border: 0; font-family: Consolas, monospace; font-size: 28pt; font-weight: 400; letter-spacing: .04em; }
.cover p { color: #bbb; margin: 4px; }
.shots { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.shots figure { margin: 0; } .shots img { width: 100%; border: 1px solid #000; } figcaption { font-size: 8.5pt; color: #555; }
.shots figure.tall img { width: 60%; }
</style></head><body>
<div class="cover">
  <img src="${img('BXC-MediaPlayer_Icon.png')}" alt="">
  <h1>[ BXC-MediaPlayer ]</h1>
  <p>Documentación técnica y de usuario · versión ${version}</p>
  <p><b>Creado por BXC Jaime A. Zegpi B.</b></p>
  <p>https://github.com/jaimezegpi/BXC-MediaPlayer</p>
</div>
<section class="chapter"><div class="chap">Interfaz</div><h1>Capturas</h1>
<p>Capturas de la interfaz con el tema BXC Minimal (tomadas con el motor web de desarrollo reproduciendo audio de prueba).</p>
<div class="shots">${shots.map(([f, c]) => `<figure class="${f.includes('mobile') ? 'tall' : ''}"><img src="${img(f)}"><figcaption>${c}</figcaption></figure>`).join('')}</div>
</section>
${body}
</body></html>`;

const outHtml = path.join(root, 'dist', 'BXC-MediaPlayer_Documentation.html');
const outPdf = path.join(root, 'BXC-MediaPlayer_Documentation.pdf');
fs.mkdirSync(path.dirname(outHtml), { recursive: true });
fs.writeFileSync(outHtml, html);

const browsers = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
];
const exe = browsers.find(b => fs.existsSync(b));
if (!exe) { console.log('HTML generado en', outHtml, '(no se encontró Edge/Chrome para el PDF)'); process.exit(0); }
const profile = path.join(require('os').tmpdir(), 'bxc-pdf-profile');
execFileSync(exe, ['--headless', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, '--no-pdf-header-footer', `--print-to-pdf=${outPdf}`, 'file:///' + outHtml.replace(/\\/g, '/')], { stdio: 'inherit', timeout: 120000 });
console.log('✓', outPdf, fs.statSync(outPdf).size, 'bytes');
