// Pulse Rings — example plugin for the BXC Visualizer SDK (API 1).
// Runs inside a sandboxed iframe. Only `bxc` is available (no network, no storage).
bxc.register({
  init(ctx, env) {
    return { rot: 0, pulse: 0 };
  },
  render(ctx, f, env, st) {
    const { w, h, dpr, color, settings } = env;
    const TAU = bxc.util.TAU;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, w, h);
    st.rot += 0.01 * settings.spin * (1 + f.mid);
    if (f.beat) st.pulse = 1;
    st.pulse *= 0.9;
    const cx = w / 2, cy = h / 2, m = Math.min(w, h);
    ctx.strokeStyle = color;
    for (let i = 0; i < settings.rings; i++) {
      const k = (i + 1) / settings.rings;
      const v = bxc.util.avg(f.bands, Math.floor(k * 56), Math.floor(k * 56) + 8);
      ctx.globalAlpha = 0.2 + v * 0.8;
      ctx.lineWidth = (1 + v * 3 + st.pulse * 2) * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, k * m * 0.42 * (1 + st.pulse * 0.06), st.rot * (i % 2 ? 1 : -1), st.rot * (i % 2 ? 1 : -1) + TAU * (0.35 + v * 0.65));
      ctx.stroke();
    }
    if (settings.arc) {
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      for (let i = 0; i < 64; i++) {
        const a = Math.PI + (i / 63) * Math.PI;
        const r = m * 0.12 + f.bands[i] * m * 0.12;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
});
