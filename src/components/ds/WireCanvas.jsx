import React, { useEffect, useRef } from 'react';
import { gsap } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';

/**
 * Real-time 3D wireframe art drawn on a 2D canvas (no WebGL needed).
 *   shape: 'torus' | 'globe' | 'mountain'
 *   tint:  'white' | 'blue'
 * Slowly rotates, leans toward the cursor, and spins a little more as the page scrolls.
 */

/* ───────── geometry ───────── */
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const sm = (t) => t * t * (3 - 2 * t);
const vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  const u = sm(xf), v = sm(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const ridged = (x, y) => {
  let amp = 1, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < 4; i++) { const n = 1 - Math.abs(vnoise(x * f, y * f) * 2 - 1); sum += n * n * amp; norm += amp; amp *= 0.5; f *= 2.1; }
  return sum / norm;
};

const buildTorus = (lo) => {
  const R = 1, r = 0.42, U = lo ? 36 : 56, V = lo ? 18 : 26, lines = [];
  const P = (u, v) => { const a = (u / U) * Math.PI * 2, b = (v / V) * Math.PI * 2; return [(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)]; };
  for (let u = 0; u < U; u++) { const l = []; for (let v = 0; v <= V; v++) l.push(P(u, v)); lines.push(l); }
  for (let v = 0; v < V; v++) { const l = []; for (let u = 0; u <= U; u++) l.push(P(u, v)); lines.push(l); }
  return lines;
};
const buildGlobe = (lo) => {
  const lines = [], N = lo ? 40 : 64;
  for (let lat = -75; lat <= 75; lat += 15) {
    const l = [], phi = (lat * Math.PI) / 180;
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; l.push([Math.cos(phi) * Math.cos(a), Math.sin(phi), Math.cos(phi) * Math.sin(a)]); }
    lines.push(l);
  }
  for (let lon = 0; lon < 360; lon += 15) {
    const l = [], a = (lon * Math.PI) / 180;
    for (let i = 0; i <= 40; i++) { const phi = -Math.PI / 2 + (i / 40) * Math.PI; l.push([Math.cos(phi) * Math.cos(a), Math.sin(phi), Math.cos(phi) * Math.sin(a)]); }
    lines.push(l);
  }
  return lines;
};
const buildMountain = (lo) => {
  const C = lo ? 46 : 72, Rr = lo ? 28 : 44, H = [];
  for (let j = 0; j <= Rr; j++) {
    const row = [];
    for (let i = 0; i <= C; i++) {
      const x = (i / C) * 2 - 1, z = (j / Rr) * 2 - 1;
      const env = Math.exp(-((x - 0.15) ** 2 * 2.2 + z * z * 2.8)) * 1.15 + 0.12;
      row.push((ridged(x * 2.2 + 3.1, z * 2.2 + 1.7) * env - 0.1) * 1.05);
    }
    H.push(row);
  }
  const lines = [];
  const pt = (i, j) => [((i / C) * 2 - 1) * 1.7, H[j][i], ((j / Rr) * 2 - 1) * 1.1];
  for (let j = 0; j <= Rr; j++) { const l = []; for (let i = 0; i <= C; i++) l.push(pt(i, j)); lines.push(l); }
  for (let i = 0; i <= C; i += 2) { const l = []; for (let j = 0; j <= Rr; j++) l.push(pt(i, j)); lines.push(l); }
  return lines;
};
const SHAPES = { torus: buildTorus, globe: buildGlobe, mountain: buildMountain };
const isSmall = () => typeof window !== 'undefined' && window.innerWidth < 768;

const COLORS = { white: '255,255,255', blue: '0,150,255', ink: '8,12,16' };
const ALPHAS = [0.1, 0.22, 0.4, 0.7];

export default function WireCanvas({ shape = 'torus', tint = 'white', scale = 0.42, tilt, spin = 0.18, className = '', pointer = true, offset = [0, 0], lineWidth = 1, fade = false }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const lines = SHAPES[shape](isSmall());
    const mountain = shape === 'mountain';
    const baseTilt = tilt ?? (shape === 'torus' ? 1.05 : shape === 'globe' ? 0.35 : 0.5);
    const reduce = prefersReducedMotion();
    const col = COLORS[tint] || COLORS.white;

    let w = 0, h = 0, dpr = 1, visible = true;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.max(1, w * dpr); canvas.height = Math.max(1, h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '120px' });
    io.observe(canvas);

    const ptr = { x: 0, y: 0 }, ptrT = { x: 0, y: 0 };
    let currentScrollY = window.scrollY;
    const onScrollPassive = () => { currentScrollY = window.scrollY; };
    window.addEventListener('scroll', onScrollPassive, { passive: true });
    const onMove = (e) => {
      const r = canvas.getBoundingClientRect();
      ptrT.x = gsap.utils.clamp(-1.2, 1.2, (e.clientX - (r.left + r.width / 2)) / window.innerWidth * 2);
      ptrT.y = gsap.utils.clamp(-1.2, 1.2, (e.clientY - (r.top + r.height / 2)) / window.innerHeight * 2);
    };
    if (pointer) window.addEventListener('pointermove', onMove, { passive: true });

    let isDarkTheme = document.documentElement.classList.contains('dark');
    let darkBlend = isDarkTheme ? 1 : 0;
    const themeObserver = new MutationObserver(() => {
      isDarkTheme = document.documentElement.classList.contains('dark');
      if (reduce) {
        darkBlend = isDarkTheme ? 1 : 0;
        draw(0);
      }
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    let t = 0, lastY = currentScrollY, scrollSpin = 0;
    const paths = ALPHAS.map(() => new Path2D());

    const draw = (dt) => {
      const sy = currentScrollY; scrollSpin += (sy - lastY) * 0.0016; lastY = sy;
      scrollSpin *= 0.96;
      ptr.x += (ptrT.x - ptr.x) * 0.06; ptr.y += (ptrT.y - ptr.y) * 0.06;
      const targetBlend = isDarkTheme ? 1 : 0;
      if (reduce) darkBlend = targetBlend;
      else darkBlend += (targetBlend - darkBlend) * Math.min(1, dt * 8);
      if (!reduce) t += dt;

      const ry = mountain ? Math.sin(t * 0.25) * 0.28 + ptr.x * 0.2 + scrollSpin * 0.2 : t * spin + ptr.x * 0.5 + scrollSpin;
      const rx = baseTilt + ptr.y * 0.25 - (mountain ? 0 : Math.sin(t * 0.4) * 0.05);
      const cosY = Math.cos(ry), sinY = Math.sin(ry), cosX = Math.cos(rx), sinX = Math.sin(rx);
      const s = Math.min(w, h) * scale * (mountain ? 1.35 : 1) * dpr;
      const cx = (w / 2 + offset[0] * w) * dpr, cy = (h / 2 + offset[1] * h) * dpr;
      const cam = 3.6, f = 3.6;
      const mixRgb = (a, b, mix) => {
        const [r1, g1, b1] = a.split(',').map(Number);
        const [r2, g2, b2] = b.split(',').map(Number);
        return `${Math.round(r1 + (r2 - r1) * mix)},${Math.round(g1 + (g2 - g1) * mix)},${Math.round(b1 + (b2 - b1) * mix)}`;
      };
      const lineCol = tint === 'contrast'
        ? mixRgb(COLORS.white, COLORS.ink, darkBlend)
        : tint === 'white'
        ? mixRgb(COLORS.ink, COLORS.white, darkBlend)
        : col;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let b = 0; b < paths.length; b++) paths[b] = new Path2D();

      for (const l of lines) {
        let px = 0, py = 0, pz = 0, py3 = 0;
        for (let i = 0; i < l.length; i++) {
          const p = l[i];
          const x1 = p[0] * cosY + p[2] * sinY, z1 = -p[0] * sinY + p[2] * cosY;
          const y2 = p[1] * cosX - z1 * sinX, z2 = p[1] * sinX + z1 * cosX;
          const k = f / (cam + z2);
          const X = cx + x1 * k * s, Y = cy - y2 * k * s;
          if (i > 0) {
            const depth = (pz + z2) / 2;
            let a = mountain ? 0.22 + Math.max(0, Math.min(1, ((py3 + p[1]) / 2) / 0.85)) * 0.78 - depth * 0.06 : 0.55 - depth * 0.38;
            const bi = Math.max(0, Math.min(3, Math.floor(a * 4)));
            paths[bi].moveTo(px, py); paths[bi].lineTo(X, Y);
          }
          px = X; py = Y; pz = z2; py3 = p[1];
        }
      }
      ctx.lineWidth = lineWidth * dpr;
      for (let b = 0; b < paths.length; b++) { ctx.strokeStyle = `rgba(${lineCol},${ALPHAS[b]})`; ctx.stroke(paths[b]); }
    };

    const tick = (_t, ms) => { if (visible && !document.hidden) draw(Math.min(ms, 50) / 1000); };
    if (reduce) draw(0); else gsap.ticker.add(tick);
    return () => { gsap.ticker.remove(tick); themeObserver.disconnect(); ro.disconnect(); io.disconnect(); window.removeEventListener('scroll', onScrollPassive); window.removeEventListener('pointermove', onMove); };
  }, [shape, tint, scale, tilt, spin, pointer, offset, lineWidth, fade]);

  const mask = fade ? 'linear-gradient(to right, transparent, #000 14%, #000 86%, transparent)' : undefined;
  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none block h-full w-full ${className}`} style={fade ? { maskImage: mask, WebkitMaskImage: mask } : undefined} />;
}
