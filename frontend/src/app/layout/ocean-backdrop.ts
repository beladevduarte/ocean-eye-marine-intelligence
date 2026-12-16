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

interface Particle {
  x: number;
  y: number;
  z: number; // 0 = fundo, 1 = perto da câmera
  r: number;
  drift: number;
  phase: number;
}

interface Spark {
  x: number;
  y: number;
  life: number;
  vx: number;
  vy: number;
  hue: number;
}

interface Ripple {
  x: number;
  y: number;
  age: number;
}

const SURFACE_TOP = [14, 92, 128];
const SURFACE_BOTTOM = [5, 38, 66];
const ABYSS_TOP = [3, 16, 32];
const ABYSS_BOTTOM = [1, 4, 10];

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c: number[], alpha = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;

/**
 * Fundo animado em canvas: raios de sol que somem com a profundidade, neve marinha com
 * paralaxe do mouse, bioluminescência seguindo o cursor nas zonas escuras, uma baleia
 * passando ao longe e um pulso de sonar a cada clique. Respeita "reduzir movimento".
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
  private particles: Particle[] = [];
  private sparks: Spark[] = [];
  private ripples: Ripple[] = [];
  private mouse = { x: 0.5, y: 0.5, px: -1, py: -1 };
  private whale = { x: -0.3, y: 0.35, speed: 0.00012, active: false, wait: 600 };

  constructor() {
    effect(() => {
      this.targetDark = darkness(this.depth.meters());
    });

    afterNextRender(() => this.zone.runOutsideAngular(() => this.start()));
  }

  private start(): void {
    const canvas = this.canvas().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let frame = 0;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round((width * height) / 9000);
      this.particles = Array.from({ length: count }, () => this.newParticle(width, height, true));
    };

    const onMove = (e: PointerEvent) => {
      this.mouse.x = e.clientX / width;
      this.mouse.y = e.clientY / height;
      if (this.dark > 0.35 && !reduceMotion && Math.random() < 0.6) {
        this.sparks.push({
          x: e.clientX + (Math.random() - 0.5) * 18,
          y: e.clientY + (Math.random() - 0.5) * 18,
          life: 1,
          vx: (Math.random() - 0.5) * 0.4,
          vy: -Math.random() * 0.5,
          hue: 170 + Math.random() * 40,
        });
      }
    };

    const onClick = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      // Só pulsa ao clicar na "água", não em botões, links ou no mapa.
      if (target.closest('a, button, input, select, textarea, .leaflet-container, .panel')) return;
      this.ripples.push({ x: e.clientX, y: e.clientY, age: 0 });
    };

    const draw = () => {
      frame++;
      this.dark += (this.targetDark - this.dark) * 0.03;
      const d = this.dark;

      // Coluna d'água
      const top = mix(SURFACE_TOP, ABYSS_TOP, d);
      const bottom = mix(SURFACE_BOTTOM, ABYSS_BOTTOM, d);
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, rgb(top));
      gradient.addColorStop(1, rgb(bottom));
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      this.drawLightRays(ctx, width, height, frame, 1 - d);
      this.drawCaustics(ctx, width, frame, 1 - d);
      this.drawWhale(ctx, width, height, frame, d);
      this.drawParticles(ctx, width, height, frame, d);
      this.drawSparks(ctx);
      this.drawRipples(ctx);

      if (!reduceMotion) raf = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onClick, { passive: true });

    if (reduceMotion) {
      this.dark = this.targetDark;
      draw();
      // Sem animação contínua: só redesenha quando a profundidade muda.
      const timer = setInterval(() => {
        if (Math.abs(this.dark - this.targetDark) > 0.001) {
          this.dark = this.targetDark;
          draw();
        }
      }, 300);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    } else {
      raf = requestAnimationFrame(draw);
    }

    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onClick);
    });
  }

  private newParticle(width: number, height: number, anywhere: boolean): Particle {
    const z = Math.random();
    return {
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : height + 10,
      z,
      r: 0.4 + z * 1.8,
      drift: 0.08 + z * 0.35,
      phase: Math.random() * Math.PI * 2,
    };
  }

  private drawLightRays(ctx: CanvasRenderingContext2D, w: number, h: number, frame: number, light: number): void {
    if (light < 0.05) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rays = 7;
    for (let i = 0; i < rays; i++) {
      const sway = Math.sin(frame * 0.004 + i * 1.7) * 60;
      const x = (w / rays) * (i + 0.5) + sway + (this.mouse.x - 0.5) * 40;
      const spread = 90 + (i % 3) * 50;
      const alpha = (0.05 + 0.04 * Math.sin(frame * 0.01 + i)) * light;
      const g = ctx.createLinearGradient(0, 0, 0, h * 0.85);
      g.addColorStop(0, `rgba(170, 235, 255, ${alpha})`);
      g.addColorStop(1, 'rgba(170, 235, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 20, 0);
      ctx.lineTo(x + 20, 0);
      ctx.lineTo(x + spread + sway * 0.6, h * 0.85);
      ctx.lineTo(x - spread + sway * 0.6, h * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Reflexo ondulado da superfície vista de baixo. */
  private drawCaustics(ctx: CanvasRenderingContext2D, w: number, frame: number, light: number): void {
    if (light < 0.05) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 1.2;
    for (let band = 0; band < 3; band++) {
      ctx.strokeStyle = `rgba(190, 245, 255, ${0.07 * light})`;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) {
        const y = 14 + band * 16 +
          Math.sin(x * 0.012 + frame * 0.02 + band) * 6 +
          Math.sin(x * 0.031 - frame * 0.013) * 3;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, w: number, h: number, frame: number, dark: number): void {
    const px = (this.mouse.x - 0.5) * 30;
    const py = (this.mouse.y - 0.5) * 20;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.y -= p.drift * 0.35;
      p.x += Math.sin(frame * 0.01 + p.phase) * 0.15 * p.z;
      if (p.y < -10) this.particles[i] = this.newParticle(w, h, false);

      const x = p.x + px * p.z;
      const y = p.y + py * p.z;
      // Nas zonas fundas alguns pontos brilham como plâncton bioluminescente.
      const glow = dark > 0.4 && i % 9 === 0;
      const twinkle = 0.5 + 0.5 * Math.sin(frame * 0.03 + p.phase);
      ctx.fillStyle = glow
        ? `rgba(90, 255, 220, ${0.35 + 0.5 * twinkle * dark})`
        : `rgba(200, 230, 245, ${0.12 + 0.35 * p.z})`;
      ctx.beginPath();
      ctx.arc(x, y, glow ? p.r + 0.6 : p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawSparks(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.sparks = this.sparks.filter((s) => s.life > 0);
    for (const s of this.sparks) {
      s.x += s.vx;
      s.y += s.vy;
      s.life -= 0.012;
      const r = 2 + (1 - s.life) * 4;
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 3);
      g.addColorStop(0, `hsla(${s.hue}, 100%, 70%, ${s.life * 0.9})`);
      g.addColorStop(1, `hsla(${s.hue}, 100%, 60%, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRipples(ctx: CanvasRenderingContext2D): void {
    this.ripples = this.ripples.filter((r) => r.age < 1);
    for (const r of this.ripples) {
      r.age += 0.012;
      for (let ring = 0; ring < 3; ring++) {
        const age = r.age - ring * 0.12;
        if (age <= 0) continue;
        ctx.strokeStyle = `rgba(120, 230, 255, ${(1 - age) * 0.55})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(r.x, r.y, age * 260, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  /** Uma jubarte passa bem ao longe de tempos em tempos, quase sem contraste. */
  private drawWhale(ctx: CanvasRenderingContext2D, w: number, h: number, frame: number, dark: number): void {
    const whale = this.whale;
    if (!whale.active) {
      if (--whale.wait <= 0) {
        whale.active = true;
        whale.x = -0.35;
        whale.y = 0.25 + Math.random() * 0.4;
      }
      return;
    }

    whale.x += whale.speed * 1.6;
    if (whale.x > 1.35) {
      whale.active = false;
      whale.wait = 1800 + Math.random() * 1800;
      return;
    }

    const scale = Math.min(w, 1400) / 900;
    const x = whale.x * w;
    const y = whale.y * h + Math.sin(frame * 0.01) * 10;
    const tail = Math.sin(frame * 0.035) * 0.18;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = dark > 0.5 ? 'rgba(40, 120, 140, 0.10)' : 'rgba(2, 20, 36, 0.22)';
    ctx.beginPath();
    // Corpo
    ctx.moveTo(150, 0);
    ctx.bezierCurveTo(130, -28, 60, -38, 0, -30);
    ctx.bezierCurveTo(-60, -24, -120, -12, -160, -4);
    // Cauda
    const ty = tail * 60;
    ctx.lineTo(-200, -26 + ty);
    ctx.bezierCurveTo(-210, -20 + ty, -214, -10 + ty, -206, -2 + ty);
    ctx.lineTo(-172, 2);
    ctx.lineTo(-206, 8 + ty);
    ctx.bezierCurveTo(-214, 16 + ty, -210, 26 + ty, -198, 30 + ty);
    ctx.lineTo(-160, 6);
    ctx.bezierCurveTo(-110, 16, -40, 30, 20, 30);
    ctx.bezierCurveTo(90, 30, 140, 20, 150, 0);
    ctx.fill();
    // Nadadeira peitoral longa, marca da jubarte
    ctx.beginPath();
    ctx.moveTo(60, 18);
    ctx.bezierCurveTo(40, 50, 10, 80, -20, 92 + tail * 20);
    ctx.bezierCurveTo(0, 70, 30, 40, 40, 20);
    ctx.fill();
    ctx.restore();
  }
}
