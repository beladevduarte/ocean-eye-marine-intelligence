import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SpeciesSummary } from '../../core/models';
import { photoOf } from '../../core/photos';

interface Round {
  answer: SpeciesSummary;
  options: SpeciesSummary[];
  /** Ponto da foto onde o zoom começa, para não mostrar sempre o centro. */
  focus: { x: number; y: number };
}

/** Embaralha sem alterar a lista original. */
export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Monta uma rodada: uma espécie com foto e três alternativas diferentes dela. */
export function buildRound(pool: readonly SpeciesSummary[], previous?: number, random = Math.random): Round | null {
  const withPhoto = pool.filter((s) => photoOf(s.scientificName));
  if (withPhoto.length < 4) return null;
  const candidates = withPhoto.length > 4 && previous !== undefined ? withPhoto.filter((s) => s.id !== previous) : withPhoto;
  const answer = candidates[Math.floor(random() * candidates.length)];
  const others = shuffle(withPhoto.filter((s) => s.id !== answer.id), random).slice(0, 3);
  return {
    answer,
    options: shuffle([answer, ...others], random),
    focus: { x: 25 + random() * 50, y: 25 + random() * 50 },
  };
}

@Component({
  selector: 'app-species-quiz',
  imports: [RouterLink],
  template: `
    @if (round(); as r) {
      <section class="quiz panel" aria-labelledby="quiz-title">
        <figure class="lens" [class.revealed]="picked() !== null"
                [style.--fx.%]="r.focus.x" [style.--fy.%]="r.focus.y">
          <img [src]="photoOf(r.answer.scientificName)!.url" alt="Foto da espécie a adivinhar" />
          @if (picked() !== null) {
            <figcaption class="photo-credit">© {{ photoOf(r.answer.scientificName)!.author }} · {{ photoOf(r.answer.scientificName)!.license }}</figcaption>
          }
        </figure>

        <div class="side">
          <div class="top">
            <span class="eyebrow">Quem é?</span>
            <span class="score mono" aria-live="polite">{{ hits() }}/{{ played() }} acertos · sequência {{ streak() }}</span>
          </div>
          <h2 id="quiz-title">
            @if (picked() === null) {
              Olhe de perto. Que espécie é essa?
            } @else if (picked() === r.answer.id) {
              Acertou: {{ r.answer.commonName }}.
            } @else {
              Era {{ r.answer.commonName }}.
            }
          </h2>

          <div class="options" role="group" aria-label="Alternativas">
            @for (o of r.options; track o.id; let i = $index) {
              <button type="button" class="option"
                      [class.right]="picked() !== null && o.id === r.answer.id"
                      [class.wrong]="picked() === o.id && o.id !== r.answer.id"
                      [disabled]="picked() !== null"
                      (click)="pick(o.id)">
                <kbd class="mono">{{ i + 1 }}</kbd>
                <span>{{ o.commonName }}</span>
              </button>
            }
          </div>

          <div class="actions">
            @if (picked() !== null) {
              <button type="button" class="btn" (click)="next()">Próxima</button>
              <a class="btn ghost" [routerLink]="['/especies', r.answer.id]">Abrir ficha</a>
            } @else {
              <span class="hint">Teclas 1 a 4 também respondem.</span>
            }
            <button type="button" class="btn ghost close" (click)="closed.emit()">Fechar jogo</button>
          </div>
        </div>
      </section>
    }
  `,
  styles: `
    .quiz {
      display: grid;
      grid-template-columns: minmax(240px, 380px) 1fr;
      gap: 22px;
      padding: 12px;
      margin-bottom: 22px;
      border-radius: 26px;
      animation: rise 0.35s ease both;
    }
    @keyframes rise { from { opacity: 0; transform: translateY(10px); } }

    .lens {
      position: relative;
      margin: 0;
      aspect-ratio: 4 / 3;
      overflow: hidden;
      border-radius: 20px;
      background: #062433;

      img {
        width: 100%; height: 100%; object-fit: cover; display: block;
        transform-origin: var(--fx) var(--fy);
        transform: scale(3.2);
        filter: blur(3px) saturate(0.7);
        transition: transform 0.9s cubic-bezier(0.2, 0.7, 0.2, 1), filter 0.6s;
      }
      &.revealed img { transform: scale(1); filter: none; }

      .photo-credit {
        position: absolute; left: 0; right: 0; bottom: 0;
        padding: 16px 12px 7px;
        background: linear-gradient(180deg, transparent, rgba(2, 12, 20, 0.85));
      }
    }

    .side { display: grid; align-content: center; gap: 14px; padding: 8px 10px 8px 0; }
    .top { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .score { font-size: 0.75rem; color: var(--text-3); }
    h2 { font-size: 1.7rem; }

    .options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .option {
      display: flex; align-items: center; gap: 10px;
      padding: 12px 14px;
      border-radius: 16px;
      border: 1px solid var(--line-strong);
      background: rgba(3, 18, 28, 0.7);
      color: var(--text);
      font: inherit; text-align: left;
      cursor: pointer;
      transition: border-color 0.2s, background 0.2s, transform 0.2s;

      &:hover:not(:disabled) { border-color: var(--accent); transform: translateY(-2px); }
      &:disabled { cursor: default; }
      &.right { border-color: var(--good); background: color-mix(in srgb, var(--good) 22%, transparent); }
      &.wrong { border-color: var(--critical); background: color-mix(in srgb, var(--critical) 20%, transparent); animation: shake 0.35s; }
    }
    kbd {
      display: inline-grid; place-items: center;
      width: 24px; height: 24px; border-radius: 50%;
      background: rgba(127, 214, 194, 0.12); color: var(--accent);
      font-size: 0.72rem;
    }
    @keyframes shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }

    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .hint { font-size: 0.8rem; color: var(--text-3); }
    .close { margin-left: auto; }

    @media (max-width: 760px) {
      .quiz { grid-template-columns: 1fr; }
      .side { padding: 0 6px 6px; }
      .options { grid-template-columns: 1fr; }
    }
    @media (prefers-reduced-motion: reduce) {
      .lens img { transition: none; }
      .option.wrong { animation: none; }
    }
  `,
  host: { '(document:keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeciesQuiz {
  readonly pool = input.required<SpeciesSummary[]>();
  readonly closed = output<void>();

  protected readonly photoOf = photoOf;
  private readonly seed = signal(0);
  private previous?: number;

  protected readonly round = computed(() => {
    this.seed();
    const r = buildRound(this.pool(), this.previous);
    this.previous = r?.answer.id;
    return r;
  });

  protected readonly picked = signal<number | null>(null);
  protected readonly hits = signal(0);
  protected readonly played = signal(0);
  protected readonly streak = signal(0);

  protected pick(id: number): void {
    const r = this.round();
    if (!r || this.picked() !== null) return;
    this.picked.set(id);
    this.played.update((n) => n + 1);
    if (id === r.answer.id) {
      this.hits.update((n) => n + 1);
      this.streak.update((n) => n + 1);
    } else {
      this.streak.set(0);
    }
  }

  protected next(): void {
    this.picked.set(null);
    this.seed.update((n) => n + 1);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    const r = this.round();
    if (!r) return;
    const n = Number(event.key);
    if (this.picked() === null && n >= 1 && n <= r.options.length) {
      event.preventDefault();
      this.pick(r.options[n - 1].id);
    } else if (this.picked() !== null && (event.key === 'Enter' || event.key === ' ') && target === document.body) {
      event.preventDefault();
      this.next();
    } else if (event.key === 'Escape') {
      this.closed.emit();
    }
  }
}
