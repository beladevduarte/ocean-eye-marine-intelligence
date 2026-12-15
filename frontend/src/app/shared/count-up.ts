import { Directive, ElementRef, effect, inject, input } from '@angular/core';
import { formatNumber } from '../core/format';

/** Anima um número subindo do zero, como a leitura de um instrumento estabilizando. */
@Directive({ selector: '[appCountUp]' })
export class CountUp {
  readonly appCountUp = input<number | null | undefined>(0);
  readonly duration = input(1400);

  private readonly el = inject(ElementRef<HTMLElement>);
  private frame = 0;

  constructor() {
    effect((onCleanup) => {
      const target = this.appCountUp() ?? 0;
      const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduce || target === 0) {
        this.el.nativeElement.textContent = formatNumber(target);
        return;
      }

      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / this.duration());
        const eased = 1 - Math.pow(1 - t, 4);
        this.el.nativeElement.textContent = formatNumber(Math.round(target * eased));
        if (t < 1) this.frame = requestAnimationFrame(tick);
      };
      this.frame = requestAnimationFrame(tick);
      onCleanup(() => cancelAnimationFrame(this.frame));
    });
  }
}
