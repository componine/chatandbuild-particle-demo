'use client';

import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const SW = 1203;
const SH = 1080;
const SVG_ASPECT = 1203 / 1080;

const REPEL_R  = 90;
const REPEL_R2 = REPEL_R * REPEL_R;
const REPEL_STR = 48;

function deviceCounts(w: number) {
  if (w < 640)  return { nStroke: 600,  nHalo: 80,  nFill: 40,  nBg: 60  };
  if (w < 1024) return { nStroke: 1200, nHalo: 180, nFill: 80,  nBg: 140 };
  return               { nStroke: 2500, nHalo: 420, nFill: 180, nBg: 280 };
}

interface Particle {
  x: number; y: number; vx: number; vy: number;
  homeX: number; homeY: number; logoX: number; logoY: number;
  radius: number; phase: number;
  driftAmpX: number; driftAmpY: number; driftSpeed: number;
}
interface BgParticle {
  x: number; y: number; vx: number; vy: number;
  homeX: number; homeY: number;
  radius: number; phase: number;
  driftAmpX: number; driftAmpY: number; driftSpeed: number;
}

function cornerPos(w: number, h: number) {
  const f = 0.28;
  if (Math.random() < 0.78) return {
    x: Math.random() < 0.5 ? Math.random() * f * w : w * (1 - f) + Math.random() * f * w,
    y: Math.random() < 0.5 ? Math.random() * f * h : h * (1 - f) + Math.random() * f * h,
  };
  return { x: Math.random() * w, y: Math.random() * h };
}

function logoTransform(cw: number, ch: number) {
  const hScale = cw < 640 ? 0.82 : 0.90;
  const wCap   = cw < 640 ? 0.90 : 0.92;
  let lh = ch * hScale, lw = lh * SVG_ASPECT;
  if (lw > cw * wCap) { lw = cw * wCap; lh = lw / SVG_ASPECT; }
  return { lw, lh, ox: (cw - lw) / 2, oy: (ch - lh) / 2 };
}

function raster(img: HTMLImageElement): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = SW; c.height = SH;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, img.naturalWidth || SW, img.naturalHeight || SH, 0, 0, SW, SH);
  return ctx.getImageData(0, 0, SW, SH).data;
}

function isDark(d: Uint8ClampedArray, idx: number, aMin = 10, bMax = 200) {
  const i = idx * 4;
  return d[i + 3] > aMin && (d[i] + d[i + 1] + d[i + 2]) / 3 < bMax;
}

function sampleStroke(d: Uint8ClampedArray, cw: number, ch: number, n: number) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < SW * SH; i++) if (isDark(d, i)) pts.push({ x: i % SW, y: (i / SW) | 0 });
  const step = Math.max(1, Math.floor(pts.length / n));
  const { lw, lh, ox, oy } = logoTransform(cw, ch);
  return pts.filter((_, i) => i % step === 0).slice(0, n)
    .map(({ x, y }) => ({ x: ox + (x / SW) * lw, y: oy + (y / SH) * lh }));
}

function sampleInterior(
  stroke: Uint8ClampedArray, fill: Uint8ClampedArray,
  cw: number, ch: number, nPerTier: number,
): { x: number; y: number; tier: number }[] {
  const N = SW * SH;
  const bnd = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (isDark(stroke, i) || isDark(fill, i, 50, 200)) bnd[i] = 1;

  const out = new Uint8Array(N);
  const q = new Uint32Array(N); let qH = 0, qT = 0;
  const seed = (i: number) => { if (!bnd[i] && !out[i]) { out[i] = 1; q[qT++] = i; } };
  for (let x = 0; x < SW; x++) { seed(x); seed((SH - 1) * SW + x); }
  for (let y = 0; y < SH; y++) { seed(y * SW); seed(y * SW + SW - 1); }
  while (qH < qT) {
    const i = q[qH++]; const x = i % SW, y = (i / SW) | 0;
    if (x > 0       && !bnd[i-1]   && !out[i-1])   { out[i-1]   = 1; q[qT++] = i-1;   }
    if (x < SW - 1  && !bnd[i+1]   && !out[i+1])   { out[i+1]   = 1; q[qT++] = i+1;   }
    if (y > 0       && !bnd[i-SW]  && !out[i-SW])  { out[i-SW]  = 1; q[qT++] = i-SW;  }
    if (y < SH - 1  && !bnd[i+SW]  && !out[i+SW])  { out[i+SW]  = 1; q[qT++] = i+SW;  }
  }

  const interior = new Uint8Array(N);
  let count = 0;
  for (let i = 0; i < N; i++) if (!bnd[i] && !out[i]) { interior[i] = 1; count++; }
  if (count < 100) return [];

  const dist = new Uint16Array(N).fill(9999);
  const q2 = new Uint32Array(N); let q2H = 0, q2T = 0;
  for (let i = 0; i < N; i++) if (bnd[i]) { dist[i] = 0; q2[q2T++] = i; }
  while (q2H < q2T) {
    const i = q2[q2H++]; const d = dist[i] + 1; const x = i % SW, y = (i / SW) | 0;
    const ns = [x > 0 ? i-1:-1, x<SW-1?i+1:-1, y>0?i-SW:-1, y<SH-1?i+SW:-1];
    for (const ni of ns) if (ni >= 0 && dist[ni] === 9999) { dist[ni] = d; q2[q2T++] = ni; }
  }

  const t0: {x:number;y:number}[] = [], t1: {x:number;y:number}[] = [], t2: {x:number;y:number}[] = [];
  for (let i = 0; i < N; i++) {
    if (!interior[i]) continue;
    const d = dist[i];
    const pt = { x: i % SW, y: (i / SW) | 0 };
    if (d <= 5) t0.push(pt); else if (d <= 14) t1.push(pt); else if (d <= 32) t2.push(pt);
  }

  const sub = (arr: {x:number;y:number}[], n: number) => {
    const step = Math.max(1, Math.floor(arr.length / n));
    return arr.filter((_, i) => i % step === 0).slice(0, n);
  };
  const { lw, lh, ox, oy } = logoTransform(cw, ch);
  const proj = (p: {x:number;y:number}) => ({ x: ox + (p.x / SW) * lw, y: oy + (p.y / SH) * lh });
  return [
    ...sub(t0, nPerTier).map(p => ({ ...proj(p), tier: 0 })),
    ...sub(t1, nPerTier).map(p => ({ ...proj(p), tier: 1 })),
    ...sub(t2, nPerTier).map(p => ({ ...proj(p), tier: 2 })),
  ];
}

export default function ParticleField() {
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    particles:     [] as Particle[],
    haloParticles: [] as Particle[],
    fp0: [] as Particle[], fp1: [] as Particle[], fp2: [] as Particle[],
    bgParticles:   [] as BgParticle[],
    strokeData: null as Uint8ClampedArray | null,
    fillData:   null as Uint8ClampedArray | null,
    progress: 0, colorT: 0, dpr: 1,
    rafId: 0, width: 0, height: 0, ready: false, tick: 0,
    mouseX: 0, mouseY: 0, mouseActive: false,
  });

  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;
    const canvas    = canvasRef.current;
    const container = containerRef.current;
    const state     = stateRef.current;

    function syncSize() {
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth, h = window.innerHeight;
      canvas.width  = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width  = w + 'px';
      canvas.style.height = h + 'px';
      state.dpr = dpr; state.width = w; state.height = h;
    }

    function buildParticles(logoPos: {x:number;y:number}[], intPos: {x:number;y:number;tier:number}[]) {
      const { width: w, height: h } = state;
      const { nStroke, nHalo, nBg } = deviceCounts(w);

      state.particles = Array.from({ length: nStroke }, (_, i) => {
        const hx = Math.random() * w, hy = Math.random() * h;
        const l  = logoPos[i] ?? { x: Math.random() * w, y: Math.random() * h };
        return { x: hx, y: hy, vx: 0, vy: 0, homeX: hx, homeY: hy, logoX: l.x, logoY: l.y,
          radius: 0.8 + Math.random() * 1.4, phase: Math.random() * Math.PI * 2,
          driftAmpX: 6 + Math.random() * 14, driftAmpY: 6 + Math.random() * 14,
          driftSpeed: 0.002 + Math.random() * 0.005 };
      });

      const haloStep = Math.max(1, Math.floor(logoPos.length / nHalo));
      state.haloParticles = logoPos
        .filter((_, i) => i % haloStep === 0).slice(0, nHalo)
        .map(l => {
          const hx = Math.random() * w, hy = Math.random() * h;
          const angle = Math.random() * Math.PI * 2;
          const dist  = 12 + Math.random() * 22;
          return { x: hx, y: hy, vx: 0, vy: 0, homeX: hx, homeY: hy,
            logoX: l.x + Math.cos(angle) * dist, logoY: l.y + Math.sin(angle) * dist,
            radius: 0.5 + Math.random() * 0.8, phase: Math.random() * Math.PI * 2,
            driftAmpX: 10 + Math.random() * 16, driftAmpY: 10 + Math.random() * 16,
            driftSpeed: 0.0015 + Math.random() * 0.003 };
        });

      state.fp0 = []; state.fp1 = []; state.fp2 = [];
      for (const pos of intPos) {
        const hx = Math.random() * w, hy = Math.random() * h;
        const p: Particle = { x: hx, y: hy, vx: 0, vy: 0, homeX: hx, homeY: hy,
          logoX: pos.x, logoY: pos.y, radius: 0.5 + Math.random() * 0.9,
          phase: Math.random() * Math.PI * 2,
          driftAmpX: 3 + Math.random() * 6, driftAmpY: 3 + Math.random() * 6,
          driftSpeed: 0.001 + Math.random() * 0.003 };
        if (pos.tier === 0) state.fp0.push(p);
        else if (pos.tier === 1) state.fp1.push(p);
        else state.fp2.push(p);
      }

      state.bgParticles = Array.from({ length: nBg }, () => {
        const { x: hx, y: hy } = cornerPos(w, h);
        return { x: hx, y: hy, vx: 0, vy: 0, homeX: hx, homeY: hy,
          radius: 0.7 + Math.random() * 1.2, phase: Math.random() * Math.PI * 2,
          driftAmpX: 4 + Math.random() * 8, driftAmpY: 4 + Math.random() * 8,
          driftSpeed: 0.002 + Math.random() * 0.005 };
      });
      state.ready = true;
    }

    function recompute() {
      if (!state.strokeData || !state.fillData) return;
      const { nStroke, nFill } = deviceCounts(state.width);
      const logoPos = sampleStroke(state.strokeData, state.width, state.height, nStroke);
      const intPos  = sampleInterior(state.strokeData, state.fillData, state.width, state.height, nFill);
      buildParticles(logoPos, intPos);
    }

    function drawBatch(ctx: CanvasRenderingContext2D, ps: Particle[], logo: boolean) {
      ctx.beginPath();
      for (const p of ps) {
        const ds = logo ? Math.max(0.18, 1 - state.progress) : 1;
        const dx = Math.sin(state.tick * p.driftSpeed + p.phase) * p.driftAmpX * ds;
        const dy = Math.cos(state.tick * p.driftSpeed * 0.73 + p.phase) * p.driftAmpY * ds;
        const tx = p.homeX + (logo ? (p.logoX - p.homeX) * state.progress : 0) + dx;
        const ty = p.homeY + (logo ? (p.logoY - p.homeY) * state.progress : 0) + dy;
        p.x += (tx - p.x) * 0.08;
        p.y += (ty - p.y) * 0.08;
        if (state.mouseActive) {
          const cdx = p.x - state.mouseX, cdy = p.y - state.mouseY;
          const d2 = cdx * cdx + cdy * cdy;
          if (d2 < REPEL_R2 && d2 > 0) {
            const d = Math.sqrt(d2);
            const f = (1 - d / REPEL_R) * REPEL_STR;
            p.x += (cdx / d) * f;
            p.y += (cdy / d) * f;
          }
        }
        ctx.moveTo(p.x + p.radius, p.y);
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    function animate() {
      const ctx = canvas.getContext('2d');
      if (!ctx || !state.ready) { state.rafId = requestAnimationFrame(animate); return; }

      state.tick++;
      state.colorT += (state.progress - state.colorT) * 0.08;
      const t = state.colorT;
      const r = Math.round(t * 59), g = Math.round(t * 130), b = Math.round(t * 246);

      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      ctx.clearRect(0, 0, state.width, state.height);

      ctx.fillStyle = `rgb(${r},${g},${b})`;
      drawBatch(ctx, state.particles, true);

      if (state.haloParticles.length) {
        ctx.globalAlpha = t * 0.38;
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        drawBatch(ctx, state.haloParticles, true);
        ctx.globalAlpha = 1;
      }

      const tiers = [[state.fp0, 0.62], [state.fp1, 0.32], [state.fp2, 0.12]] as const;
      for (const [fp, base] of tiers) {
        if (!fp.length) continue;
        ctx.globalAlpha = base * t;
        ctx.fillStyle = 'rgb(59,130,246)';
        drawBatch(ctx, fp as Particle[], true);
      }
      ctx.globalAlpha = 1;

      const cx = state.width / 2, cy = state.height / 2;
      ctx.fillStyle = 'rgb(15,15,15)';
      ctx.beginPath();
      for (const p of state.bgParticles) {
        const dx = Math.sin(state.tick * p.driftSpeed + p.phase) * p.driftAmpX;
        const dy = Math.cos(state.tick * p.driftSpeed * 0.73 + p.phase) * p.driftAmpY;
        const pullX = (cx - p.homeX) * state.progress * 0.08;
        const pullY = (cy - p.homeY) * state.progress * 0.08;
        p.x += (p.homeX + pullX + dx - p.x) * 0.04;
        p.y += (p.homeY + pullY + dy - p.y) * 0.04;
        if (state.mouseActive) {
          const cdx = p.x - state.mouseX, cdy = p.y - state.mouseY;
          const d2 = cdx * cdx + cdy * cdy;
          if (d2 < REPEL_R2 && d2 > 0) {
            const d = Math.sqrt(d2);
            const f = (1 - d / REPEL_R) * REPEL_STR;
            p.x += (cdx / d) * f;
            p.y += (cdy / d) * f;
          }
        }
        ctx.moveTo(p.x + p.radius, p.y); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      }
      ctx.fill();

      state.rafId = requestAnimationFrame(animate);
    }

    syncSize();
    state.rafId = requestAnimationFrame(animate);

    fetch('/logo.svg').then(res => res.text()).then(svgText => {
      const filledSvg = svgText
        .replace(' fill="none"', ' fill="black"')
        .replace(/stroke="black" stroke-width="2"/g, 'stroke="none" stroke-width="0"');
      const fillUrl = URL.createObjectURL(new Blob([filledSvg], { type: 'image/svg+xml' }));
      const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
        const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = src;
      });
      Promise.all([load('/logo.svg'), load(fillUrl)]).then(([sImg, fImg]) => {
        state.strokeData = raster(sImg);
        state.fillData   = raster(fImg);
        URL.revokeObjectURL(fillUrl);
        recompute();
      }).catch(() => buildParticles([], []));
    }).catch(() => buildParticles([], []));

    const st = ScrollTrigger.create({
      trigger: container,
      start: 'top 85%',
      end: 'center center',
      scrub: 1,
      onUpdate: (self) => { state.progress = self.progress; },
    });
    ScrollTrigger.refresh();

    // Resize / orientation change — resync canvas and reproject logo positions
    let prevW = state.width;
    const ro = new ResizeObserver(() => {
      syncSize();
      if (Math.abs(state.width - prevW) > 50) {
        prevW = state.width;
        recompute();
        ScrollTrigger.refresh();
      }
    });
    ro.observe(container);

    // Cursor repel
    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      state.mouseX = e.clientX - rect.left;
      state.mouseY = e.clientY - rect.top;
      state.mouseActive = true;
    };
    const onMouseLeave = () => { state.mouseActive = false; };
    container.addEventListener('mousemove', onMouseMove);
    container.addEventListener('mouseleave', onMouseLeave);

    // visualViewport resize (mobile address bar show/hide)
    const onVvResize = () => { syncSize(); };
    window.visualViewport?.addEventListener('resize', onVvResize);

    return () => {
      cancelAnimationFrame(state.rafId);
      st.kill();
      ro.disconnect();
      container.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('mouseleave', onMouseLeave);
      window.visualViewport?.removeEventListener('resize', onVvResize);
    };
  }, []);

  return (
    <div ref={containerRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}
