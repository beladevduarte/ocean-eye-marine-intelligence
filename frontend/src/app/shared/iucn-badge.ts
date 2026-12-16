import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ConservationStatus } from '../core/models';
import { STATUSES } from '../core/taxonomy';

/** Status da IUCN com código e texto: a cor nunca é a única pista. */
@Component({
  selector: 'app-iucn-badge',
  template: `
    <span class="badge" [class]="'badge ' + info().level" [attr.title]="'Lista Vermelha da IUCN: ' + info().label">
      <strong>{{ info().code }}</strong>
      @if (!compact()) {
        <span>{{ info().label }}</span>
      }
    </span>
  `,
  styles: `
    .badge {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 3px 9px 3px 4px; border-radius: 999px;
      font-size: 0.74rem; color: var(--text);
      background: rgba(255, 255, 255, 0.04); border: 1px solid var(--line);
    }
    strong {
      display: inline-grid; place-items: center;
      min-width: 26px; height: 20px; padding: 0 5px; border-radius: 999px;
      font-family: var(--font-mono); font-size: 0.68rem; color: #021018;
    }
    .neutral strong { background: var(--neutral); }
    .good strong { background: var(--good); color: #fff; }
    .warning strong { background: var(--warning); }
    .serious strong { background: var(--serious); }
    .critical strong { background: var(--critical); color: #fff; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IucnBadge {
  readonly status = input.required<ConservationStatus>();
  readonly compact = input(false);

  protected readonly info = computed(() => STATUSES[this.status()]);
}
