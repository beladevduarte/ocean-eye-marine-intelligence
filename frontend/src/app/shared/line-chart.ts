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

export interface ChartPoint {
  /** Rótulo curto do eixo X ("14 dez", "09h"). */
  label: string;
  /** Rótulo completo para o tooltip. */
  title: string;
  value: number;
}

const PAD = { top: 14, right: 14, bottom: 24, left: 42 };

/**
 * Série única ao longo do tempo (temperatura, telemetria). Escala Y ajustada à faixa dos dados,
 * porque o que interessa é a variação (25,8 → 27,1 °C), e não a distância até zero.
 * Linha tracejada quando o dado é simulado.
 */
@Component({
  selector: 'app-line-chart',
  template: `
    <div class="wrap" (pointerleave)="hover.set(null)">
      @if (points().length > 1) {
        <svg [attr.viewBox]="'0 0 ' + width() + ' ' + height()" [attr.height]="height()" role="img"
             [attr.aria-label]="ariaLabel()" (pointermove)="onMove($event)">
          <defs>
            <linearGradient [attr.id]="gradientId" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" [attr.stop-color]="color()" stop-opacity="0.3" />
              <stop offset="100%" [attr.stop-color]="color()" stop-opacity="0" />
            </linearGradient>
          </defs>
          @for (t of yTicks(); track t.y) {
            <line class="grid" [attr.x1]="pad.left" [attr.x2]="width() - pad.right" [attr.y1]="t.y" [attr.y2]="t.y" />
            <text class="axis" [attr.x]="pad.left - 8" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text>
          }
          @for (t of xTicks(); track t.x) {
            <text class="axis" [attr.x]="t.x" [attr.y]="height() - 6" text-anchor="middle">{{ t.label }}</text>
          }
          <path [attr.d]="area()" [attr.fill]="'url(#' + gradientId + ')'" />
          <path class="line" [class.dashed]="dashed()" [attr.d]="line()" [attr.stroke]="color()" />
          @if (hover(); as h) {
            <line class="cross" [attr.x1]="h.x" [attr.x2]="h.x" [attr.y1]="pad.top" [attr.y2]="height() - pad.bottom" />
            <circle class="dot" [attr.cx]="h.x" [attr.cy]="h.y" r="5" [attr.fill]="color()" />
          }
        </svg>
        @if (hover(); as h) {
          <div class="tip" [style.left.px]="tipX(h.x)" [style.top.px]="h.y">
            <strong>{{ h.value.toFixed(decimals()) }} {{ unit() }}</strong>
            <span>{{ h.title }}</span>
          </div>
        }
        <table class="sr-only">
          <caption>{{ ariaLabel() }}</caption>
          <tbody>
            @for (p of data(); track $index) {
              <tr><td>{{ p.title }}</td><td>{{ p.value }} {{ unit() }}</td></tr>
            }
          </tbody>
        </table>
      } @else {
        <p class="none">Sem leituras para mostrar.</p>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .wrap { position: relative; }
    svg { width: 100%; display: block; touch-action: none; }
    .grid { stroke: rgba(130, 210, 255, 0.08); }
    .axis { fill: var(--text-3); font-size: 10.5px; font-family: var(--font-mono); }
    .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .line.dashed { stroke-dasharray: 5 4; }
    .cross { stroke: rgba(232, 246, 255, 0.35); stroke-dasharray: 3 3; }
    .dot { stroke: var(--surface-solid); stroke-width: 2; }
    .tip {
      position: absolute; transform: translate(-50%, calc(-100% - 14px)); pointer-events: none;
      display: grid; gap: 2px; padding: 7px 10px; border-radius: 12px; white-space: nowrap;
      background: rgba(4, 20, 36, 0.96); border: 1px solid var(--line-strong); font-size: 0.78rem;
    }
    .tip span { color: var(--text-2); }
    .none { color: var(--text-3); font-size: 0.85rem; text-align: center; margin: 30px 0; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineChart {
  readonly data = input.required<ChartPoint[]>();
  readonly unit = input('');
  readonly color = input('#7fd6c2');
  readonly dashed = input(false);
  readonly height = input(190);
  readonly decimals = input(1);
  readonly ariaLabel = input('Série temporal');

  protected readonly pad = PAD;
  protected readonly gradientId = `lc-${Math.random().toString(36).slice(2, 8)}`;
  protected readonly width = signal(520);
  protected readonly hover = signal<(ChartPoint & { x: number; y: number }) | null>(null);
  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const ro = new ResizeObserver(([e]) => this.width.set(Math.max(220, e.contentRect.width)));
      ro.observe(this.host.nativeElement);
      destroyRef.onDestroy(() => ro.disconnect());
    });
  }

  private readonly range = computed(() => {
    const values = this.data().map((p) => p.value);
    if (values.length === 0) return { min: 0, max: 1 };
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = Math.max((max - min) * 0.15, 0.1);
    return { min: min - padding, max: max + padding };
  });

  protected readonly points = computed(() => {
    const d = this.data();
    const { min, max } = this.range();
    const w = this.width() - PAD.left - PAD.right;
    const h = this.height() - PAD.top - PAD.bottom;
    const step = d.length > 1 ? w / (d.length - 1) : 0;
    return d.map((p, i) => ({ ...p, x: PAD.left + i * step, y: PAD.top + h - ((p.value - min) / (max - min)) * h }));
  });

  protected readonly line = computed(() =>
    this.points().map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(''));

  protected readonly area = computed(() => {
    const p = this.points();
    if (!p.length) return '';
    const base = this.height() - PAD.bottom;
    return `${this.line()}L${p[p.length - 1].x},${base}L${p[0].x},${base}Z`;
  });

  protected readonly yTicks = computed(() => {
    const { min, max } = this.range();
    const h = this.height() - PAD.top - PAD.bottom;
    return [0, 0.5, 1].map((f) => ({ y: PAD.top + h - f * h, label: (min + (max - min) * f).toFixed(this.decimals()) }));
  });

  protected readonly xTicks = computed(() => {
    const p = this.points();
    if (p.length < 2) return [];
    const count = Math.max(2, Math.min(6, Math.floor(this.width() / 90)));
    const every = Math.ceil((p.length - 1) / (count - 1));
    return p.filter((_, i) => i % every === 0);
  });

  protected tipX(x: number): number {
    return Math.min(Math.max(x, 70), this.width() - 70);
  }

  protected onMove(event: PointerEvent): void {
    const rect = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * this.width();
    this.hover.set(this.points().reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)));
  }
}
