import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Hotspot } from '../../core/models';

const SWEEP_SECONDS = 6;
const SIZE = 320;
const R = SIZE / 2 - 12;

/** Área monitorada (mesmo recorte da ingestão do OBIS). */
const AREA = { minLon: -55, maxLon: -25, minLat: -35, maxLat: 6 };

/**
 * Sonar com os hotspots reais de registros. Cada eco acende quando o feixe passa,
 * e o tamanho do eco acompanha a quantidade de registros na célula.
 */
@Component({
  selector: 'app-sonar',
  template: `
    <div class="sonar" [style.--sweep]="sweep + 's'">
      <svg [attr.viewBox]="'0 0 ' + size + ' ' + size" role="img"
           aria-label="Sonar com as regiões de maior concentração de registros">
        <defs>
          <radialGradient id="sonar-bg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#0b3550" />
            <stop offset="100%" stop-color="#020d18" />
          </radialGradient>
        </defs>
        <circle [attr.cx]="c" [attr.cy]="c" [attr.r]="r" fill="url(#sonar-bg)" class="rim" />
        @for (ring of [0.25, 0.5, 0.75]; track ring) {
          <circle [attr.cx]="c" [attr.cy]="c" [attr.r]="r * ring" class="ring" />
        }
        <line [attr.x1]="c - r" [attr.x2]="c + r" [attr.y1]="c" [attr.y2]="c" class="ring" />
        <line [attr.x1]="c" [attr.x2]="c" [attr.y1]="c - r" [attr.y2]="c + r" class="ring" />

        @for (b of blips(); track $index) {
          <g class="blip" [style.animation-delay]="b.delay + 's'" (click)="selected.emit(b.hotspot)"
             (keydown.enter)="selected.emit(b.hotspot)" tabindex="0" role="button"
             [attr.aria-label]="b.hotspot.records + ' registros de ' + b.hotspot.distinctSpecies + ' espécies'">
            <circle [attr.cx]="b.x" [attr.cy]="b.y" [attr.r]="b.size * 2.2" class="echo" />
            <circle [attr.cx]="b.x" [attr.cy]="b.y" [attr.r]="b.size" class="core" />
          </g>
        }
      </svg>
      <div class="beam" aria-hidden="true"></div>
      <span class="label n">N</span>
      <span class="label s">S</span>
      <span class="label w">W</span>
      <span class="label e">E</span>
    </div>
  `,
  styles: `
    :host { display: block; }
    .sonar { position: relative; width: 100%; max-width: 340px; aspect-ratio: 1; margin: 0 auto; }
    svg { width: 100%; height: 100%; display: block; }
    .rim { stroke: rgba(127, 214, 194, 0.4); stroke-width: 1.5; }
    .ring { fill: none; stroke: rgba(127, 214, 194, 0.14); }
    .beam {
      position: absolute; inset: 12px; border-radius: 50%; pointer-events: none;
      background: conic-gradient(from 0deg, rgba(127, 214, 194, 0.45), rgba(127, 214, 194, 0.08) 40deg, transparent 70deg);
      animation: sweep var(--sweep) linear infinite;
      mask: radial-gradient(circle, #000 69%, transparent 70.5%);
    }
    @keyframes sweep { to { transform: rotate(360deg); } }
    .blip { cursor: pointer; opacity: 0.25; animation: echo var(--sweep) linear infinite; outline: none; }
    .blip:hover, .blip:focus-visible { opacity: 1; animation: none; }
    .blip:focus-visible .echo { stroke: #fff; stroke-width: 1.5; }
    .core { fill: #7cf5d6; filter: drop-shadow(0 0 6px #7cf5d6); }
    .echo { fill: rgba(124, 245, 214, 0.15); }
    @keyframes echo {
      0% { opacity: 1; }
      60% { opacity: 0.25; }
      100% { opacity: 0.25; }
    }
    .label { position: absolute; font-family: var(--font-mono); font-size: 0.7rem; color: var(--text-3); }
    .n { top: -4px; left: 50%; transform: translateX(-50%); }
    .s { bottom: -4px; left: 50%; transform: translateX(-50%); }
    .w { left: -4px; top: 50%; transform: translateY(-50%); }
    .e { right: -4px; top: 50%; transform: translateY(-50%); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sonar {
  readonly hotspots = input<Hotspot[]>([]);
  readonly selected = output<Hotspot>();

  protected readonly size = SIZE;
  protected readonly c = SIZE / 2;
  protected readonly r = R;
  protected readonly sweep = SWEEP_SECONDS;

  protected readonly blips = computed(() => {
    const spots = this.hotspots();
    const max = Math.max(1, ...spots.map((h) => h.records));
    const lonSpan = AREA.maxLon - AREA.minLon;
    const latSpan = AREA.maxLat - AREA.minLat;
    const span = Math.max(lonSpan, latSpan);

    return spots
      .map((h) => {
        // Projeta lon/lat dentro do círculo, mantendo a proporção.
        const nx = (h.centerLon - (AREA.minLon + AREA.maxLon) / 2) / span;
        const ny = ((AREA.minLat + AREA.maxLat) / 2 - h.centerLat) / span;
        const x = this.c + nx * 2 * R * 0.92;
        const y = this.c + ny * 2 * R * 0.92;
        // Ângulo no sentido horário a partir do norte, igual ao giro do feixe.
        const angle = (Math.atan2(x - this.c, -(y - this.c)) * 180) / Math.PI;
        const turn = ((angle + 360) % 360) / 360;
        return {
          hotspot: h,
          x,
          y,
          size: 2.5 + Math.sqrt(h.records / max) * 5,
          delay: turn * SWEEP_SECONDS - SWEEP_SECONDS,
        };
      })
      .filter((b) => Math.hypot(b.x - this.c, b.y - this.c) < R - 4);
  });
}
