# BXC Visualizer SDK (API 1)

**BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.**

Los plugins agregan visualizadores. Se distribuyen como un único archivo `.bxcviz` (JSON) y se instalan desde
*Settings → Plugins → Instalar desde archivo*.

## Estructura de un plugin

```
mi-plugin/
  manifest.json
  plugin.js
```

`manifest.json`:

```json
{
  "bxcPlugin": 1,
  "type": "visualizer",
  "id": "com.autor.mivisualizador",
  "name": "Mi visualizador",
  "author": "Nombre del autor",
  "version": "1.0.0",
  "api": "1",
  "license": "MIT",
  "description": "Qué hace.",
  "homepage": "https://...",
  "settings": [
    { "key": "amount", "label": "Intensidad", "type": "range", "min": 0, "max": 1, "step": 0.05, "default": 0.5 },
    { "key": "mirror", "label": "Reflejo", "type": "bool", "default": true },
    { "key": "tint", "label": "Color", "type": "color", "default": "#ffffff" },
    { "key": "mode", "label": "Modo", "type": "select", "options": ["a", "b"], "default": "a" }
  ],
  "main": "plugin.js"
}
```

`plugin.js` recibe un único objeto `bxc` y debe llamar a `bxc.register`:

```js
bxc.register({
  init(ctx, env) { return { t: 0 }; },              // estado propio
  render(ctx, frame, env, state) {                   // cada cuadro
    const { w, h, color, settings } = env;
    ctx.fillStyle = env.bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (let i = 0; i < frame.wave.length; i++) {
      const x = i / (frame.wave.length - 1) * w, y = h / 2 + frame.wave[i] * h * 0.4 * settings.amount;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  },
  resize(env, state) {},                             // opcional
  destroy(state) {}                                  // opcional
});
```

### `frame`

| Campo | Tipo | Descripción |
|---|---|---|
| `bands` | `Float32Array(64)` 0–1 | espectro en bandas logarítmicas 30 Hz–16 kHz |
| `wave` | `Float32Array(128)` −1–1 | forma de onda |
| `rms` | número | nivel RMS |
| `bass`, `mid`, `treble` | 0–1 | energía por rango (≈30–145 Hz, 145 Hz–2.3 kHz, 2.3–16 kHz) |
| `energy` | 0–1 | energía ponderada |
| `beat` | boolean | golpe detectado en graves |
| `t` | segundos | tiempo |

### `env`

`w`, `h` (px del canvas), `dpr`, `time`, `color`, `accent`, `dim`, `bg` (colores del tema activo),
`settings` (valores actuales), `playing`.

### `bxc.util`

`TAU`, `clamp(v, a, b)`, `avg(array, from, to)`.

## Empaquetar

```bash
node sdk/tools/pack-plugin.js sdk/examples/pulse-rings dist/pulse-rings.bxcviz
```

## Reglas de validación y seguridad

- `id` en formato `com.autor.nombre` (espacio `com.bxc.builtin` reservado), versión semver, `api` = 1.
- Código ≤ 200 KB; hasta 24 ajustes de tipo `range`, `bool`, `color` o `select`.
- Antes de instalar se muestran nombre, autor declarado, versión, tamaño y **SHA-256**; el usuario confirma.
- El código corre en un `<iframe sandbox="allow-scripts">` con origen opaco y CSP `default-src 'none'`:
  sin red, sin almacenamiento, sin acceso a la biblioteca, ajustes ni archivos. Solo recibe cuadros por
  `postMessage` y dibuja en su canvas.
- Si falla 3 veces o no responde al iniciar, se desactiva automáticamente (se puede reactivar en su detalle).

Ejemplo completo: `sdk/examples/pulse-rings` (incluido también como `www/extensions/examples/pulse-rings.bxcviz`,
instalable con *Plugins → Instalar ejemplo*).
