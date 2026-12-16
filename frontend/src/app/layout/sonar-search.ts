import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, output, signal, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { OceanEyeApi } from '../core/api.service';
import { Logbook } from '../core/logbook';
import { photoOf } from '../core/photos';
import { GROUPS } from '../core/taxonomy';
import { SpeciesSummary } from '../core/models';
import { STATIONS } from './stations';

export interface SonarHit {
  kind: 'station' | 'species';
  label: string;
  detail: string;
  path: string;
  photo?: string;
  seen?: boolean;
}

export function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Nota de 0 a 3: começo do nome vale mais que começo de palavra, que vale mais que trecho. */
export function score(term: string, ...fields: string[]): number {
  if (!term) return 0;
  let best = 0;
  for (const field of fields) {
    const text = normalize(field);
    if (text.startsWith(term)) return 3;
    if (text.split(/\s+/).some((w) => w.startsWith(term))) best = Math.max(best, 2);
    else if (text.includes(term)) best = Math.max(best, 1);
  }
  return best;
}

/** Junta módulos e espécies numa lista só, ordenada pela nota. Sem busca, mostra os módulos e as espécies mais registradas. */
export function sonarHits(query: string, species: readonly SpeciesSummary[], seen: ReadonlySet<number> = new Set(), limit = 8): SonarHit[] {
  const term = normalize(query);
  const stations: (SonarHit & { s: number })[] = STATIONS.map((st) => ({
    kind: 'station',
    label: st.label,
    detail: `${st.depth.toLocaleString('pt-BR')} m`,
    path: st.path,
    s: term ? score(term, st.label) : 1,
  }));
  const fish: (SonarHit & { s: number; n: number })[] = species.map((sp) => ({
    kind: 'species',
    label: sp.commonName,
    detail: `${sp.scientificName} · ${GROUPS[sp.group].label}`,
    path: `/especies/${sp.id}`,
    photo: photoOf(sp.scientificName)?.url,
    seen: seen.has(sp.id),
    s: term ? score(term, sp.commonName, sp.scientificName, sp.commonNameEn) : 0.5,
    n: sp.occurrenceCount,
  }));
  if (!term) {
    const top = [...fish].sort((a, b) => b.n - a.n).slice(0, Math.max(0, limit - stations.length));
    return [...stations, ...top].map(strip);
  }
  return [...stations, ...fish]
    .filter((h) => h.s > 0)
    .sort((a, b) => b.s - a.s || a.label.localeCompare(b.label, 'pt-BR'))
    .slice(0, limit)
    .map(strip);
}

function strip({ kind, label, detail, path, photo, seen }: SonarHit): SonarHit {
  return { kind, label, detail, path, photo, seen };
}

/** Busca rápida (Ctrl+K): um pulso de sonar que acha módulos e espécies pelo nome. */
@Component({
  selector: 'app-sonar-search',
  template: `
    <div class="scrim" (click)="closed.emit()"></div>
    <section class="sonar" role="dialog" aria-modal="true" aria-label="Busca rápida">
      <div class="field">
        <svg class="ping" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="11" /></svg>
        <input #box type="text" role="combobox" aria-autocomplete="list" aria-controls="sonar-list" [attr.aria-expanded]="true"
               [attr.aria-activedescendant]="hits().length ? 'sonar-' + active() : null"
               placeholder="Procure um animal ou um módulo" autocomplete="off" spellcheck="false"
               [value]="query()" (input)="type($any($event.target).value)" (keydown)="keys($event)" />
        <kbd class="mono">Esc</kbd>
      </div>

      <ul id="sonar-list" role="listbox" aria-label="Resultados">
        @for (h of hits(); track h.path; let i = $index) {
          <li [id]="'sonar-' + i" role="option" [attr.aria-selected]="i === active()" [class.on]="i === active()"
              (pointerenter)="active.set(i)" (click)="go(h)">
            @if (h.photo) {
              <img [src]="h.photo" alt="" loading="lazy" />
            } @else {
              <span class="dot mono" aria-hidden="true">{{ h.kind === 'station' ? '↓' : '·' }}</span>
            }
            <span class="txt">
              <strong>{{ h.label }}</strong>
              <small [class.mono]="h.kind === 'station'">{{ h.detail }}</small>
            </span>
            @if (h.seen) { <span class="seen">no diário</span> }
            <span class="kind">{{ h.kind === 'station' ? 'Módulo' : 'Espécie' }}</span>
          </li>
        } @empty {
          <li class="none">
            @if (species.isLoading()) { Varrendo o fundo... } @else { O sonar não encontrou nada com "{{ query() }}". }
          </li>
        }
      </ul>

      <footer class="mono"><span><kbd>↑</kbd><kbd>↓</kbd> escolher</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Ctrl</kbd><kbd>K</kbd> abrir e fechar</span></footer>
    </section>
  `,
  styleUrl: './sonar-search.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SonarSearch {
  private readonly api = inject(OceanEyeApi);
  private readonly router = inject(Router);
  private readonly logbook = inject(Logbook);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  readonly closed = output<void>();

  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly species = rxResource({ stream: () => this.api.species() });
  protected readonly hits = computed(() => sonarHits(this.query(), this.species.value() ?? [], this.logbook.seen()));

  constructor() {
    effect(() => this.box().nativeElement.focus());
  }

  protected type(value: string): void {
    this.query.set(value);
    this.active.set(0);
  }

  protected keys(event: KeyboardEvent): void {
    const n = this.hits().length;
    if (event.key === 'ArrowDown' && n) {
      event.preventDefault();
      this.active.update((i) => (i + 1) % n);
    } else if (event.key === 'ArrowUp' && n) {
      event.preventDefault();
      this.active.update((i) => (i - 1 + n) % n);
    } else if (event.key === 'Enter' && n) {
      event.preventDefault();
      this.go(this.hits()[this.active()]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closed.emit();
    }
  }

  protected go(hit: SonarHit): void {
    this.closed.emit();
    this.router.navigateByUrl(hit.path);
  }
}
