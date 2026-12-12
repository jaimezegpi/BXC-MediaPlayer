#!/usr/bin/env node
/**
 * BXC Visualizer SDK — packs a plugin folder (manifest.json + main JS) into a
 * single installable .bxcviz file.
 *   node sdk/tools/pack-plugin.js sdk/examples/pulse-rings [out.bxcviz]
 * BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
 */
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
if (!dir) { console.error('uso: pack-plugin.js <carpeta> [salida.bxcviz]'); process.exit(1); }
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const code = fs.readFileSync(path.join(dir, manifest.main || 'plugin.js'), 'utf8');
const pkg = { ...manifest, code };
delete pkg.main;
const errors = [];
if (pkg.bxcPlugin !== 1) errors.push('bxcPlugin debe ser 1');
if (pkg.type !== 'visualizer') errors.push('type debe ser "visualizer"');
if (!/^[a-z0-9]+(\.[a-z0-9-]+){1,5}$/.test(pkg.id || '')) errors.push('id inválido');
if (!/^\d+\.\d+\.\d+/.test(pkg.version || '')) errors.push('version debe ser semver');
if (code.length > 200 * 1024) errors.push('código > 200 KB');
if (errors.length) { console.error('Errores:\n - ' + errors.join('\n - ')); process.exit(2); }
const out = process.argv[3] || path.join(dir, `${pkg.id}-${pkg.version}.bxcviz`);
fs.writeFileSync(out, JSON.stringify(pkg, null, 2));
console.log('OK →', out);
