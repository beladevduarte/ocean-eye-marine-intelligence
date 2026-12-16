import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { formatNumber } from '../core/format';
import { YearCount } from '../core/models';

const PAD = { top: 16, right: 16, bottom: 26, left: 44 };

/**
 * Registros por ano: uma série, então sem legenda. Linha de 2px, área suave,
 * cruz de leitura com tooltip no hover e tabela acessível para leitores de tela.
 */
@Component({
  selector: 'app-trend-chart',
  template: `
    <div class="wrap" (pointerleave)="hover.set(null)">
      @if (points().length > 1) {
        <svg [attr.viewBox]="'0 0 ' + width() + ' ' + height()" [attr.height]="height()" role="img"
             [attr.aria-label]="ariaLabel()" (pointermove)="onMove($event)">
          <defs>
            <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stop-color="#7fd6c2" stop-opacity="0.35" />
              <stop offset="100%" stop-color="#7fd6c2" stop-opacity="0" />
            </linearGradient>
          </defs>

          @for (tick of yTicks(); track tick.value) {
            <line class="grid" [attr.x1]="pad.left" [attr.x2]="width() - pad.right" [attr.y1]="tick.y" [attr.y2]="tick.y" />
            <text class="axis" [attr.x]="pad.left - 8" [attr.y]="tick.y + 4" text-anchor="end">{{ tick.label }}</text>
          }
          @for (tick of xTicks(); track tick.year) {
            <text class="axis" [attr.x]="tick.x" [attr.y]="height() - 6" text-anchor="middle">{{ tick.year }}</text>
          }

          <path class="area" [attr.d]="areaPath()" fill="url(#trend-fill)" />
          <path class="line" [attr.d]="linePath()" />

          @if (hover(); as h) {
            <line class="cross" [attr.x1]="h.x" [attr.x2]="h.x" [attr.y1]="pad.top" [attr.y2]="height() - pad.bottom" />
            <circle class="dot" [attr.cx]="h.x" [attr.cy]="h.y" r="5" />
          }
        </svg>

        @if (hover(); as h) {
          <div class="tip" [style.left.px]="h.x" [style.top.px]="h.y">
            <strong>{{ h.year }}</strong>
            <span>{{ format(h.records) }} registros</span>
          </div>
        }

        <table class="sr-only">
          <caption>{{ ariaLabel() }}</caption>
          <thead><tr><th>Ano</th><th>Registros</th></tr></thead>
          <tbody>
            @for (p of data(); track p.year) {
              <tr><td>{{ p.year }}</td><td>{{ p.records }}</td></tr>
            }
          </tbody>
        </table>
      } @else {
        <p class="empty-chart">Ainda não há anos suficientes para mostrar uma tendência.</p>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .wrap { position: relative; }
    svg { width: 100%; display: block; touch-action: none; }
    .grid { stroke: rgba(130, 210, 255, 0.08); }
    .axis { fill: var(--text-3); font-size: 11px; font-family: var(--font-mono); }
    .line { fill: none; stroke: #7fd6c2; stroke-width: 2; stroke-linejoin: round; filter: drop-shadow(0 0 6px rgba(127, 214, 194, 0.5)); }
    .cross { stroke: rgba(232, 246, 255, 0.35); stroke-dasharray: 3 3; }
    .dot { fill: #7fd6c2; stroke: var(--surface-solid); stroke-width: 2; }
    .tip {
      position: absolute; transform: translate(-50%, calc(-100% - 14px)); pointer-events: none;
      display: grid; gap: 2px; padding: 7px 10px; border-radius: 12px; white-space: nowrap;
      background: rgba(4, 20, 36, 0.96); border: 1px solid var(--line-strong); font-size: 0.78rem;
    }
    .tip span { color: var(--text-2); }
    .empty-chart { color: var(--text-3); font-size: 0.85rem; margin: 24px 0; text-align: center; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrendChart {
  readonly data = input.required<YearCount[]>();
  readonly height = input(200);
  readonly ariaLabel = input('Registros por ano');

  protected readonly pad = PAD;
  protected readonly width = signal(600);
  protected readonly hover = signal<{ x: number; y: number; year: number; records: number } | null>(null);
  protected readonly format = formatNumber;

  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(([entry]) => this.width.set(Math.max(240, entry.contentRect.width)));
      observer.observe(this.host.nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** Preenche anos sem registro com zero, para o eixo do tempo não mentir. */
  private readonly series = computed(() => {
    const data = [...this.data()].sort((a, b) => a.year - b.year);
    if (data.length === 0) return [];
    const byYear = new Map(data.map((d) => [d.year, d.records]));
    const out: YearCount[] = [];
    for (let y = data[0].year; y <= data[data.length - 1].year; y++) out.push({ year: y, records: byYear.get(y) ?? 0 });
    return out;
  });

  private readonly max = computed(() => niceMax(Math.max(1, ...this.series().map((d) => d.records))));

  protected readonly points = computed(() => {
    const s = this.series();
    const w = this.width() - PAD.left - PAD.right;
    const h = this.height() - PAD.top - PAD.bottom;
    const max = this.max();
    const step = s.length > 1 ? w / (s.length - 1) : 0;
    return s.map((d, i) => ({ ...d, x: PAD.left + i * step, y: PAD.top + h - (d.records / max) * h }));
  });

  protected readonly linePath = computed(() =>
    this.points().map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(''));

  protected readonly areaPath = computed(() => {
    const p = this.points();
    if (p.length === 0) return '';
    const base = this.height() - PAD.bottom;
    return `${this.linePath()}L${p[p.length - 1].x},${base}L${p[0].x},${base}Z`;
  });

  protected readonly yTicks = computed(() => {
    const max = this.max();
    const h = this.height() - PAD.top - PAD.bottom;
    return [0, 0.5, 1].map((f) => ({ value: max * f, label: formatNumber(max * f), y: PAD.top + h - f * h }));
  });

  protected readonly xTicks = computed(() => {
    const p = this.points();
    if (p.length === 0) return [];
    const count = Math.min(6, p.length);
    const every = Math.max(1, Math.round((p.length - 1) / (count - 1 || 1)));
    return p.filter((_, i) => i % every === 0 || i === p.length - 1)
      .filter((pt, i, arr) => i === arr.length - 1 || arr[arr.length - 1].x - pt.x > 36);
  });

  protected onMove(event: PointerEvent): void {
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * this.width();
    const nearest = this.points().reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best));
    this.hover.set(nearest);
  }
}

/** Arredonda o topo do eixo para 1, 2 ou 5 × 10ⁿ. */
export function niceMax(value: number): number {
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const f = value / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nice * exp;
}
