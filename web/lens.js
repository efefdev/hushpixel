// Hero demo: a decoder lens that reveals a hidden message inside a generated "photo".

const ACCENT = '#c6f432';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296);
}

function paintScene(g, w, h) {
  const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#1b2440');
  sky.addColorStop(0.45, '#6b4a6e');
  sky.addColorStop(0.8, '#e0855a');
  sky.addColorStop(1, '#f6c27a');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);

  const sun = g.createRadialGradient(w * 0.66, h * 0.56, 0, w * 0.66, h * 0.56, w * 0.22);
  sun.addColorStop(0, 'rgba(255,236,190,1)');
  sun.addColorStop(0.18, 'rgba(255,214,150,.9)');
  sun.addColorStop(1, 'rgba(255,170,110,0)');
  g.fillStyle = sun; g.fillRect(0, 0, w, h);

  const r = rng(11);
  const ridge = (base, amp, color, rough) => {
    g.beginPath(); g.moveTo(0, h);
    let y = base;
    for (let x = 0; x <= w; x += 6) {
      y += (r() - 0.5) * rough;
      y = Math.max(base - amp, Math.min(base + amp, y));
      g.lineTo(x, y + Math.sin(x / (w / 3.1)) * amp * 0.6);
    }
    g.lineTo(w, h); g.closePath(); g.fillStyle = color; g.fill();
  };
  ridge(h * 0.5, h * 0.06, '#4b3a5c', 10);
  ridge(h * 0.57, h * 0.05, '#2c2640', 12);
  ridge(h * 0.63, h * 0.035, '#171728', 9);

  const sea = g.createLinearGradient(0, h * 0.64, 0, h);
  sea.addColorStop(0, '#3a2e4a'); sea.addColorStop(1, '#0d1020');
  g.fillStyle = sea; g.fillRect(0, h * 0.64, w, h * 0.36);
  for (let i = 0; i < 70; i++) {
    const yy = h * 0.65 + (i / 70) ** 1.6 * h * 0.35;
    const len = (20 + r() * 90) * (1 - i / 90);
    g.fillStyle = `rgba(255,${190 + r() * 40},${120 + r() * 50},${0.5 * (1 - i / 70)})`;
    g.fillRect(w * 0.66 - len / 2 + (r() - 0.5) * 40, yy, len, 1.5 + i / 40);
  }
  const img = g.getImageData(0, 0, w, h);
  const n = rng(5);
  for (let i = 0; i < img.data.length; i += 4) {
    const d = (n() - 0.5) * 14;
    img.data[i] += d; img.data[i + 1] += d; img.data[i + 2] += d;
  }
  g.putImageData(img, 0, 0);
}

function paintXray(g, scene, w, h, lines) {
  g.drawImage(scene, 0, 0);
  g.fillStyle = 'rgba(6,8,10,.82)'; g.fillRect(0, 0, w, h);
  const cell = Math.round(w / 64);
  const r = rng(42);
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      const v = r();
      if (v < 0.55) continue;
      g.fillStyle = `rgba(198,244,50,${(v - 0.55) * 0.55})`;
      g.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }
  const fs = Math.round(w / 34);
  g.font = `500 ${fs}px ui-monospace, "SF Mono", Menlo, monospace`;
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.shadowColor = ACCENT; g.shadowBlur = fs * 0.5;
  g.fillStyle = ACCENT;
  const text = lines.join('  ·  ') + '  ·  ';
  const tw = g.measureText(text).width;
  for (let row = 0, y = fs; y < h; row++, y += fs * 1.9) {
    for (let x = -((row * tw * 0.37) % tw); x < w; x += tw) g.fillText(text, x, y);
  }
  g.shadowBlur = 0;
}

export function initLens(canvas, getLines) {
  const ctx = canvas.getContext('2d');
  const scene = document.createElement('canvas');
  const xray = document.createElement('canvas');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1;
  let target = null, pos = { x: 0, y: 0 }, t0 = performance.now(), visible = true, raf = 0, lastMove = 0;

  function build() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    W = Math.max(320, Math.round(rect.width * dpr));
    H = Math.round(W * 0.75);
    canvas.width = W; canvas.height = H;
    for (const c of [scene, xray]) { c.width = W; c.height = H; }
    paintScene(scene.getContext('2d'), W, H);
    paintXray(xray.getContext('2d'), scene, W, H, getLines());
    if (!pos.x) pos = { x: W * 0.42, y: H * 0.44 };
    draw();
  }

  function draw() {
    const R = W * 0.19;
    ctx.drawImage(scene, 0, 0);
    ctx.save();
    ctx.beginPath(); ctx.arc(pos.x, pos.y, R, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(xray, 0, 0);
    ctx.restore();
    ctx.lineWidth = 2 * dpr; ctx.strokeStyle = ACCENT;
    ctx.beginPath(); ctx.arc(pos.x, pos.y, R, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1 * dpr; ctx.strokeStyle = 'rgba(198,244,50,.45)';
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2, l = i % 4 === 0 ? 10 : 5;
      ctx.beginPath();
      ctx.moveTo(pos.x + Math.cos(a) * (R + 4 * dpr), pos.y + Math.sin(a) * (R + 4 * dpr));
      ctx.lineTo(pos.x + Math.cos(a) * (R + (4 + l) * dpr), pos.y + Math.sin(a) * (R + (4 + l) * dpr));
      ctx.stroke();
    }
    ctx.font = `600 ${11 * dpr}px ui-monospace, Menlo, monospace`;
    ctx.fillStyle = ACCENT; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const label = 'KEY ✓ · AES-256', lw = ctx.measureText(label).width;
    let lx = pos.x + R * 0.72;
    if (lx + lw > W - 8 * dpr) lx = pos.x - R * 0.72 - lw;
    ctx.fillText(label, lx, Math.min(H - 10 * dpr, pos.y + R * 0.95));
  }

  function tick(now) {
    raf = 0;
    if (!visible) return;
    let goal = target;
    if (!goal || now - lastMove > 2500) {
      const t = (now - t0) / 1000;
      goal = { x: W * (0.5 + 0.24 * Math.sin(t * 0.45)), y: H * (0.46 + 0.17 * Math.sin(t * 0.7 + 1)) };
    }
    pos.x += (goal.x - pos.x) * 0.09;
    pos.y += (goal.y - pos.y) * 0.09;
    draw();
    raf = requestAnimationFrame(tick);
  }
  const start = () => { if (!raf && !reduced) raf = requestAnimationFrame(tick); };

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    target = { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
    lastMove = performance.now();
    if (reduced) { pos = target; draw(); } else start();
  });
  canvas.addEventListener('pointerleave', () => { target = null; });

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(canvas);
  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 150); });
  build();
  start();
  return { refresh: () => { paintXray(xray.getContext('2d'), scene, W, H, getLines()); draw(); } };
}
