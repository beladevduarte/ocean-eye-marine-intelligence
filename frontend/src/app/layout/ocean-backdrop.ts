import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  afterNextRender,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { DepthState, darkness } from '../core/depth';

interface Mote { x: number; y: number; z: number; r: number; drift: number; phase: number }
interface Spark { x: number; y: number; life: number; vx: number; vy: number; hue: number }
interface Ring { x: number; y: number; age: number }
interface Bubble { x: number; y: number; r: number; vy: number; phase: number }
interface Fish { x: number; y: number; vx: number; vy: number; len: number; phase: number }
interface Jelly { x: number; y: number; r: number; phase: number; hue: number }
interface Gull { x: number; y: number; speed: number; phase: number; size: number }

type RGB = [number, number, number];

const SKY_TOP: RGB = [11, 45, 69];
const SKY_MID: RGB = [47, 111, 140];
const SKY_HORIZON: RGB = [233, 185, 141];
const SHALLOW_TOP: RGB = [26, 122, 145];
const SHALLOW_BOTTOM: RGB = [8, 58, 86];
const ABYSS_TOP: RGB = [3, 17, 28];
const ABYSS_BOTTOM: RGB = [1, 5, 10];

const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
const rgb = (c: RGB, alpha = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const COLUMN = 10;

/**
 * O mar em corte transversal, desenhado em canvas.
 *
 * Acima da linha d'água (só no início do painel): céu de fim de tarde, sol baixo e gaivotas.
 * A superfície é uma corda de molas: o cursor cruzando a linha, um clique ou uma bolha
 * chegando lá em cima fazem ondas de verdade. Embaixo: raios de sol, neve marinha com
 * paralaxe, um cardume que foge do cursor, uma jubarte ao longe e, nas zonas escuras,
 * águas-vivas e plâncton bioluminescente. Respeita "reduzir movimento".
 */
@Component({
  selector: 'app-ocean-backdrop',
  template: `<canvas #canvas aria-hidden="true"></canvas>`,
  styles: `
    :host { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
    canvas { width: 100%; height: 100%; display: block; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OceanBackdrop {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly depth = inject(DepthState);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  private targetDark = 0;
  private dark = 0;
  private targetLine = 0;
  private line = 0;

  private w = 0;
  private h = 0;
  private t = 0;
  private motes: Mote[] = [];
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private bubbles: Bubble[] = [];
  private fish: Fish[] = [];
  private jellies: Jelly[] = [];
  private gulls: Gull[] = [];
  private heights = new Float32Array(0);
  private speeds = new Float32Array(0);
  private mouse = { x: -999, y: -999, nx: 0.5, ny: 0.5, inside: false };
  private whale = { x: -0.4, yr: 0.5, active: false, wait: 420 };

  constructor() {
    effect(() => {
      this.targetDark = darkness(this.depth.meters());
      this.targetLine = this.depth.waterline();
    });
    afterNextRender(() => this.zone.runOutsideAngular(() => this.start()));
  }

  /** Altura da superfície (em px) numa coluna. */
  private surfaceY(x: number): number {
    const base = this.line * this.h;
    const i = clamp(Math.round(x / COLUMN), 0, this.heights.length - 1);
    return base + Math.sin(x * 0.008 + this.t * 0.018) * 5 + Math.sin(x * 0.021 - this.t * 0.027) * 2.5 + (this.heights[i] ?? 0);
  }

  private poke(x: number, force: number): void {
    const i = Math.round(x / COLUMN);
    for (let k = -2; k <= 2; k++) {
      const j = i + k;
      if (j >= 0 && j < this.speeds.length) this.speeds[j] += force * (1 - Math.abs(k) * 0.3);
    }
  }

  private start(): void {
    const canvas = this.canvas().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = window.innerWidth;
      this.h = window.innerHeight;
      canvas.width = this.w * dpr;
      canvas.height = this.h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const area = this.w * this.h;
      this.motes = Array.from({ length: Math.round(area / 11000) }, () => this.newMote(true));
      this.fish = Array.from({ length: this.w < 700 ? 22 : 44 }, () => this.newFish());
      this.jellies = Array.from({ length: 5 }, (_, i) => this.newJelly(i, true));
      this.gulls = Array.from({ length: 3 }, (_, i) => ({
        x: Math.random() * this.w, y: 0.12 + i * 0.07, speed: 0.25 + Math.random() * 0.25, phase: Math.random() * 6, size: 5 + i * 1.5,
      }));
      const columns = Math.ceil(this.w / COLUMN) + 1;
      this.heights = new Float32Array(columns);
      this.speeds = new Float32Array(columns);
    };

    let lastY = -1;
    const onMove = (e: PointerEvent) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.nx = e.clientX / this.w;
      this.mouse.ny = e.clientY / this.h;
      this.mouse.inside = true;

      // Cruzou a linha d'água: empurra a superfície na direção do movimento.
      const sy = this.surfaceY(e.clientX);
      if (lastY >= 0 && this.line > 0.02 && (lastY - sy) * (e.clientY - sy) <= 0) {
        this.poke(e.clientX, clamp((e.clientY - lastY) * 0.9, -14, 14));
      }
      lastY = e.clientY;

      if (this.dark > 0.35 && !reduceMotion && Math.random() < 0.6) {
        this.sparks.push({
          x: e.clientX + (Math.random() - 0.5) * 18, y: e.clientY + (Math.random() - 0.5) * 18,
          life: 1, vx: (Math.random() - 0.5) * 0.4, vy: -Math.random() * 0.5, hue: 165 + Math.random() * 40,
        });
      }
    };
    const onLeave = () => {
      this.mouse.inside = false;
      this.mouse.x = this.mouse.y = -999;
      lastY = -1;
    };

    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('a, button, input, select, textarea, label, .leaflet-container, .panel, .page-head, canvas')) return;
      const sy = this.surfaceY(e.clientX);
      if (e.clientY < sy) {
        // Clique no céu: uma gota cai e respinga.
        this.poke(e.clientX, 16);
        return;
      }
      this.rings.push({ x: e.clientX, y: e.clientY, age: 0 });
      for (let i = 0; i < 12; i++) {
        this.bubbles.push({
          x: e.clientX + (Math.random() - 0.5) * 24, y: e.clientY + Math.random() * 10,
          r: 1.5 + Math.random() * 4, vy: 0.8 + Math.random() * 1.4, phase: Math.random() * 6,
        });
      }
    };

    const frame = () => {
      if (window.innerWidth !== this.w || window.innerHeight !== this.h) resize();
      this.t++;
      this.dark += (this.targetDark - this.dark) * 0.06;
      this.line += (this.targetLine - this.line) * 0.25;
      this.draw(ctx, reduceMotion);
      if (!reduceMotion) raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('pointerdown', onDown, { passive: true });

    if (reduceMotion) {
      this.dark = this.targetDark;
      this.line = this.targetLine;
      this.draw(ctx, true);
      const timer = setInterval(() => {
        if (Math.abs(this.dark - this.targetDark) > 0.001 || Math.abs(this.line - this.targetLine) > 0.001) {
          this.dark = this.targetDark;
          this.line = this.targetLine;
          this.draw(ctx, true);
        }
      }, 200);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    } else {
      // Primeiro quadro já desenhado, para não abrir com a tela vazia.
      this.dark = this.targetDark;
      this.line = this.targetLine;
      this.draw(ctx, true);
      raf = requestAnimationFrame(frame);
    }

    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('pointerdown', onDown);
    });
  }

  private draw(ctx: CanvasRenderingContext2D, still: boolean): void {
    const { w, h } = this;
    const d = this.dark;
    const waterY = this.line * h;
    const light = 1 - d;

    if (!still) this.stepSurface();

    // Céu (só quando a linha d'água está na tela)
    if (waterY > 0) this.drawSky(ctx, waterY);

    // Água
    ctx.save();
    ctx.beginPath();
    if (waterY > -12) {
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + COLUMN; x += COLUMN) ctx.lineTo(x, this.surfaceY(x));
      ctx.lineTo(w, h);
      ctx.closePath();
    } else {
      ctx.rect(0, 0, w, h);
    }
    const top = mix(SHALLOW_TOP, ABYSS_TOP, d);
    const bottom = mix(SHALLOW_BOTTOM, ABYSS_BOTTOM, d);
    const water = ctx.createLinearGradient(0, Math.max(0, waterY), 0, h);
    water.addColorStop(0, rgb(top));
    water.addColorStop(1, rgb(bottom));
    ctx.fillStyle = water;
    ctx.fill();
    ctx.clip();

    this.drawRays(ctx, Math.max(0, waterY), light);
    this.drawCaustics(ctx, Math.max(0, waterY), light);
    this.drawWhale(ctx, waterY, d, still);
    this.drawMotes(ctx, waterY, d, still);
    this.drawFish(ctx, waterY, d, still);
    this.drawJellies(ctx, d, still);
    this.drawBubbles(ctx, waterY, still);
    this.drawSparks(ctx);
    this.drawRings(ctx);
    ctx.restore();

    // Linha d'água vista de lado
    if (waterY > -12) {
      ctx.save();
      ctx.beginPath();
      for (let x = 0; x <= w + COLUMN; x += COLUMN) {
        const y = this.surfaceY(x);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(236, 250, 246, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.translate(0, 5);
      ctx.strokeStyle = 'rgba(160, 230, 220, 0.25)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.restore();
    }
  }

  private stepSurface(): void {
    const n = this.heights.length;
    for (let i = 0; i < n; i++) {
      this.speeds[i] += -0.03 * this.heights[i];
      this.speeds[i] *= 0.975;
      this.heights[i] += this.speeds[i];
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < n - 1; i++) {
        const left = 0.22 * (this.heights[i] - this.heights[i - 1]);
        const right = 0.22 * (this.heights[i] - this.heights[i + 1]);
        this.speeds[i - 1] += left;
        this.speeds[i + 1] += right;
      }
    }
  }

  private drawSky(ctx: CanvasRenderingContext2D, waterY: number): void {
    const { w } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, waterY);
    sky.addColorStop(0, rgb(SKY_TOP));
    sky.addColorStop(0.55, rgb(SKY_MID));
    sky.addColorStop(1, rgb(SKY_HORIZON));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, waterY + 20);

    // Sol baixo, já perto do horizonte
    const sx = w * 0.76;
    const sy = waterY - Math.min(110, waterY * 0.28);
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 220);
    glow.addColorStop(0, 'rgba(255, 226, 180, 0.55)');
    glow.addColorStop(1, 'rgba(255, 200, 150, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 220, sy - 220, 440, 440);
    ctx.fillStyle = '#ffe3b8';
    ctx.beginPath();
    ctx.arc(sx, sy, 30, 0, Math.PI * 2);
    ctx.fill();

    // Gaivotas
    ctx.strokeStyle = 'rgba(16, 38, 52, 0.7)';
    ctx.lineWidth = 1.4;
    for (const g of this.gulls) {
      g.x += g.speed;
      if (g.x > w + 30) g.x = -30;
      const y = g.y * waterY + Math.sin(this.t * 0.01 + g.phase) * 6;
      const flap = Math.sin(this.t * 0.12 + g.phase) * g.size * 0.45;
      ctx.beginPath();
      ctx.moveTo(g.x - g.size, y - flap);
      ctx.quadraticCurveTo(g.x - g.size * 0.4, y - g.size * 0.3, g.x, y);
      ctx.quadraticCurveTo(g.x + g.size * 0.4, y - g.size * 0.3, g.x + g.size, y - flap);
      ctx.stroke();
    }
  }

  private drawRays(ctx: CanvasRenderingContext2D, from: number, light: number): void {
    if (light < 0.05) return;
    const { w, h } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const sway = Math.sin(this.t * 0.004 + i * 1.7) * 60;
      const x = (w / 7) * (i + 0.5) + sway + (this.mouse.nx - 0.5) * 40;
      const spread = 90 + (i % 3) * 50;
      const alpha = (0.05 + 0.035 * Math.sin(this.t * 0.01 + i)) * light;
      const g = ctx.createLinearGradient(0, from, 0, from + h * 0.85);
      g.addColorStop(0, `rgba(200, 245, 235, ${alpha})`);
      g.addColorStop(1, 'rgba(200, 245, 235, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 20, from);
      ctx.lineTo(x + 20, from);
      ctx.lineTo(x + spread + sway * 0.6, from + h * 0.85);
      ctx.lineTo(x - spread + sway * 0.6, from + h * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Reflexos ondulados logo abaixo da superfície. */
  private drawCaustics(ctx: CanvasRenderingContext2D, from: number, light: number): void {
    if (light < 0.05) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 1.2;
    for (let band = 0; band < 3; band++) {
      ctx.strokeStyle = `rgba(210, 250, 240, ${0.07 * light})`;
      ctx.beginPath();
      for (let x = 0; x <= this.w; x += 12) {
        const y = from + 16 + band * 16 + Math.sin(x * 0.012 + this.t * 0.02 + band) * 6 + Math.sin(x * 0.031 - this.t * 0.013) * 3;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private newMote(anywhere: boolean): Mote {
    const z = Math.random();
    return {
      x: Math.random() * this.w, y: anywhere ? Math.random() * this.h : this.h + 10,
      z, r: 0.4 + z * 1.6, drift: 0.08 + z * 0.35, phase: Math.random() * Math.PI * 2,
    };
  }

  private drawMotes(ctx: CanvasRenderingContext2D, waterY: number, dark: number, still: boolean): void {
    const px = (this.mouse.nx - 0.5) * 30;
    const py = (this.mouse.ny - 0.5) * 20;
    for (let i = 0; i < this.motes.length; i++) {
      const p = this.motes[i];
      if (!still) {
        p.y -= p.drift * 0.35;
        p.x += Math.sin(this.t * 0.01 + p.phase) * 0.15 * p.z;
        if (p.y < Math.max(-10, waterY)) this.motes[i] = this.newMote(false);
      }
      const glow = dark > 0.4 && i % 8 === 0;
      const twinkle = 0.5 + 0.5 * Math.sin(this.t * 0.03 + p.phase);
      ctx.fillStyle = glow ? `rgba(110, 255, 215, ${0.3 + 0.5 * twinkle * dark})` : `rgba(215, 238, 236, ${0.1 + 0.3 * p.z})`;
      ctx.beginPath();
      ctx.arc(p.x + px * p.z, p.y + py * p.z, glow ? p.r + 0.6 : p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private newFish(): Fish {
    const angle = Math.random() * Math.PI * 2;
    return {
      x: Math.random() * this.w, y: this.h * (0.45 + Math.random() * 0.4),
      vx: Math.cos(angle) * 1.5, vy: Math.sin(angle) * 0.5, len: 9 + Math.random() * 6, phase: Math.random() * 6,
    };
  }

  /** Cardume com regras simples de bando: separação, alinhamento, coesão e fuga do cursor. */
  private drawFish(ctx: CanvasRenderingContext2D, waterY: number, dark: number, still: boolean): void {
    const visibility = clamp(1 - dark * 1.25, 0, 1);
    if (visibility <= 0.02) return;
    const { w, h } = this;
    const top = Math.max(waterY + 40, 30);
    const bottom = h - 30;
    const target = {
      x: w * (0.5 + 0.38 * Math.sin(this.t * 0.0011)),
      y: top + (bottom - top) * (0.5 + 0.3 * Math.sin(this.t * 0.0017 + 1)),
    };

    for (const f of this.fish) {
      if (!still) {
        let ax = 0, ay = 0, cx = 0, cy = 0, avx = 0, avy = 0, n = 0;
        for (const o of this.fish) {
          if (o === f) continue;
          const dx = o.x - f.x;
          const dy = o.y - f.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 70) {
            n++;
            cx += o.x; cy += o.y; avx += o.vx; avy += o.vy;
            if (dist < 16 && dist > 0) { ax -= (dx / dist) * 0.12; ay -= (dy / dist) * 0.12; }
          }
        }
        if (n) {
          ax += (avx / n - f.vx) * 0.04 + (cx / n - f.x) * 0.0009;
          ay += (avy / n - f.vy) * 0.04 + (cy / n - f.y) * 0.0009;
        }
        ax += (target.x - f.x) * 0.00035;
        ay += (target.y - f.y) * 0.00035;

        const mdx = f.x - this.mouse.x;
        const mdy = f.y - this.mouse.y;
        const md = Math.hypot(mdx, mdy);
        if (md < 150 && md > 0) {
          const push = ((150 - md) / 150) * 0.7;
          ax += (mdx / md) * push;
          ay += (mdy / md) * push;
        }

        if (f.y < top) ay += 0.08;
        if (f.y > bottom) ay -= 0.08;
        if (f.x < -40) f.x = w + 30;
        if (f.x > w + 40) f.x = -30;

        f.vx += ax;
        f.vy += ay;
        const speed = Math.hypot(f.vx, f.vy);
        const limit = md < 150 ? 4.2 : 2.4;
        if (speed > limit) { f.vx = (f.vx / speed) * limit; f.vy = (f.vy / speed) * limit; }
        if (speed < 0.8) { f.vx *= 1.1; f.vy *= 1.1; }
        f.x += f.vx;
        f.y += f.vy;
      }

      const angle = Math.atan2(f.vy, f.vx);
      const flash = 0.55 + 0.45 * Math.abs(Math.sin(angle * 2 + this.t * 0.02 + f.phase));
      const wag = Math.sin(this.t * 0.25 + f.phase) * 0.35;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(angle);
      ctx.fillStyle = `rgba(214, 236, 236, ${0.55 * visibility * flash})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, f.len / 2, f.len / 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-f.len / 2 + 1, 0);
      ctx.lineTo(-f.len / 2 - f.len / 3.2, -f.len / 5 + wag * 3);
      ctx.lineTo(-f.len / 2 - f.len / 3.2, f.len / 5 + wag * 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private newJelly(i: number, anywhere: boolean): Jelly {
    return {
      x: this.w * (0.1 + Math.random() * 0.8), y: anywhere ? this.h * Math.random() : this.h + 80,
      r: 12 + Math.random() * 16, phase: Math.random() * 6, hue: [320, 190, 275, 200, 340][i % 5],
    };
  }

  private drawJellies(ctx: CanvasRenderingContext2D, dark: number, still: boolean): void {
    const alpha = clamp((dark - 0.55) / 0.3, 0, 1);
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.jellies.forEach((j, i) => {
      const pulse = Math.sin(this.t * 0.035 + j.phase);
      if (!still) {
        j.y -= 0.12 + Math.max(0, pulse) * 0.35;
        j.x += Math.sin(this.t * 0.004 + j.phase) * 0.2;
        const dx = j.x - this.mouse.x;
        const dy = j.y - this.mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 120 && dist > 0) { j.x += (dx / dist) * 0.6; j.y += (dy / dist) * 0.6; }
        if (j.y < -90) this.jellies[i] = this.newJelly(i, false);
      }
      const rx = j.r * (1 + 0.12 * pulse);
      const ry = j.r * (0.78 - 0.1 * pulse);
      const bell = ctx.createRadialGradient(j.x, j.y - ry * 0.3, 0, j.x, j.y, rx * 1.4);
      bell.addColorStop(0, `hsla(${j.hue}, 90%, 78%, ${0.42 * alpha})`);
      bell.addColorStop(1, `hsla(${j.hue}, 90%, 60%, 0)`);
      ctx.fillStyle = bell;
      ctx.beginPath();
      ctx.ellipse(j.x, j.y, rx, ry, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `hsla(${j.hue}, 100%, 82%, ${0.55 * alpha})`;
      ctx.lineWidth = 1;
      ctx.stroke();
      for (let k = 0; k < 5; k++) {
        const tx = j.x - rx * 0.7 + (k * rx * 1.4) / 4;
        ctx.strokeStyle = `hsla(${j.hue}, 100%, 80%, ${0.25 * alpha})`;
        ctx.beginPath();
        ctx.moveTo(tx, j.y);
        for (let s = 1; s <= 6; s++) {
          const yy = j.y + (s * j.r * 2.6) / 6;
          ctx.lineTo(tx + Math.sin(this.t * 0.04 + s * 0.8 + k + j.phase) * 3, yy);
        }
        ctx.stroke();
      }
    });
    ctx.restore();
  }

  private drawBubbles(ctx: CanvasRenderingContext2D, waterY: number, still: boolean): void {
    // De vez em quando sobe uma coluna de bolhas do fundo.
    if (!still && this.dark < 0.85 && Math.random() < 0.025) {
      const x = this.w * (Math.random() < 0.5 ? 0.12 + Math.random() * 0.1 : 0.8 + Math.random() * 0.12);
      this.bubbles.push({ x, y: this.h + 6, r: 1.5 + Math.random() * 3, vy: 0.6 + Math.random() * 0.9, phase: Math.random() * 6 });
    }
    ctx.strokeStyle = 'rgba(225, 250, 245, 0.5)';
    ctx.lineWidth = 1;
    this.bubbles = this.bubbles.filter((b) => {
      if (!still) {
        b.y -= b.vy;
        b.vy = Math.min(b.vy * 1.006, 3);
        b.x += Math.sin(this.t * 0.06 + b.phase) * 0.4;
      }
      const surface = waterY > -12 ? this.surfaceY(b.x) : -20;
      if (b.y - b.r <= surface) {
        if (waterY > -12) this.poke(b.x, -b.r * 0.8);
        return false;
      }
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    });
  }

  private drawSparks(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.sparks = this.sparks.filter((s) => s.life > 0);
    for (const s of this.sparks) {
      s.x += s.vx;
      s.y += s.vy;
      s.life -= 0.012;
      const r = (2 + (1 - s.life) * 4) * 3;
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
      g.addColorStop(0, `hsla(${s.hue}, 100%, 70%, ${s.life * 0.9})`);
      g.addColorStop(1, `hsla(${s.hue}, 100%, 60%, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRings(ctx: CanvasRenderingContext2D): void {
    this.rings = this.rings.filter((r) => r.age < 1);
    for (const r of this.rings) {
      r.age += 0.014;
      for (let ring = 0; ring < 3; ring++) {
        const age = r.age - ring * 0.12;
        if (age <= 0) continue;
        ctx.strokeStyle = `rgba(190, 245, 232, ${(1 - age) * 0.4})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(r.x, r.y, age * 220, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  /** Uma jubarte passa bem ao longe de tempos em tempos, quase sem contraste. */
  private drawWhale(ctx: CanvasRenderingContext2D, waterY: number, dark: number, still: boolean): void {
    const whale = this.whale;
    if (!whale.active) {
      if (!still && --whale.wait <= 0) {
        whale.active = true;
        whale.x = -0.35;
        whale.yr = 0.3 + Math.random() * 0.4;
      }
      return;
    }
    if (!still) whale.x += 0.0002;
    if (whale.x > 1.35) {
      whale.active = false;
      whale.wait = 1600 + Math.random() * 1600;
      return;
    }

    const { w, h } = this;
    const from = Math.max(0, waterY);
    const scale = Math.min(w, 1400) / 900;
    const x = whale.x * w;
    const y = from + (h - from) * whale.yr + Math.sin(this.t * 0.01) * 10;
    const tail = Math.sin(this.t * 0.035) * 0.18;
    const ty = tail * 60;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = dark > 0.5 ? 'rgba(60, 140, 150, 0.10)' : 'rgba(3, 30, 46, 0.24)';
    ctx.beginPath();
    ctx.moveTo(150, 0);
    ctx.bezierCurveTo(130, -28, 60, -38, 0, -30);
    ctx.bezierCurveTo(-60, -24, -120, -12, -160, -4);
    ctx.lineTo(-200, -26 + ty);
    ctx.bezierCurveTo(-210, -20 + ty, -214, -10 + ty, -206, -2 + ty);
    ctx.lineTo(-172, 2);
    ctx.lineTo(-206, 8 + ty);
    ctx.bezierCurveTo(-214, 16 + ty, -210, 26 + ty, -198, 30 + ty);
    ctx.lineTo(-160, 6);
    ctx.bezierCurveTo(-110, 16, -40, 30, 20, 30);
    ctx.bezierCurveTo(90, 30, 140, 20, 150, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(60, 18);
    ctx.bezierCurveTo(40, 50, 10, 80, -20, 92 + tail * 20);
    ctx.bezierCurveTo(0, 70, 30, 40, 40, 20);
    ctx.fill();
    ctx.restore();
  }
}
