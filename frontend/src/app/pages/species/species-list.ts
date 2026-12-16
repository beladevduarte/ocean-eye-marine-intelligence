import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, linkedSignal, signal, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { OceanEyeApi } from '../../core/api.service';
import { formatNumber } from '../../core/format';
import { Logbook } from '../../core/logbook';
import { photoOf } from '../../core/photos';
import { SpeciesGroup, SpeciesSummary } from '../../core/models';
import { GROUPS, GROUP_ORDER, STATUSES, familyOf } from '../../core/taxonomy';
import { IucnBadge } from '../../shared/iucn-badge';
import { Silhouette } from '../../shared/silhouette';
import { SpeciesQuiz } from './species-quiz';

export type SpeciesSort = 'records' | 'name' | 'threat';

/** Ordena o catálogo sem alterar a lista original. */
export function sortSpecies(list: readonly SpeciesSummary[], by: SpeciesSort): SpeciesSummary[] {
  const copy = [...list];
  if (by === 'name') return copy.sort((a, b) => a.commonName.localeCompare(b.commonName, 'pt-BR'));
  if (by === 'threat') {
    return copy.sort((a, b) => STATUSES[b.status].rank - STATUSES[a.status].rank || b.occurrenceCount - a.occurrenceCount);
  }
  return copy.sort((a, b) => b.occurrenceCount - a.occurrenceCount);
}

@Component({
  selector: 'app-species-list',
  imports: [RouterLink, Silhouette, IucnBadge, SpeciesQuiz],
  templateUrl: './species-list.html',
  styleUrl: './species-list.scss',
  host: { '(document:keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeciesList {
  private readonly api = inject(OceanEyeApi);

  protected readonly query = signal('');
  protected readonly group = signal<SpeciesGroup | null>(null);
  protected readonly threatenedOnly = signal(inject(ActivatedRoute).snapshot.queryParamMap.has('ameacadas'));
  protected readonly sort = signal<SpeciesSort>('records');
  protected readonly playing = signal(false);
  protected readonly logbook = inject(Logbook);
  /** ?diario na URL (vem do botão do diário na barra) abre o catálogo filtrado. */
  readonly diario = input<string>();
  protected readonly diaryOnly = linkedSignal(() => this.diario() !== undefined);
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');

  protected readonly sorts: { id: SpeciesSort; label: string }[] = [
    { id: 'records', label: 'Mais registros' },
    { id: 'name', label: 'A–Z' },
    { id: 'threat', label: 'Mais ameaçadas' },
  ];

  /** O catálogo é pequeno: carrega uma vez e filtra no navegador, sem esperar a rede a cada tecla. */
  protected readonly species = rxResource({ stream: () => this.api.species() });

  protected readonly filtered = computed(() => {
    const term = normalize(this.query());
    const list = (this.species.value() ?? []).filter((s) =>
      (!this.group() || s.group === this.group()) &&
      (!this.threatenedOnly() || s.isThreatened) &&
      (!this.diaryOnly() || this.logbook.has(s.id)) &&
      (!term || normalize(`${s.commonName} ${s.scientificName} ${s.commonNameEn}`).includes(term)));
    return sortSpecies(list, this.sort());
  });

  protected readonly groupOptions = computed(() => {
    const present = new Set((this.species.value() ?? []).map((s) => s.group));
    return GROUP_ORDER.filter((g) => present.has(g)).map((g) => ({ id: g, label: GROUPS[g].plural }));
  });

  protected readonly GROUPS = GROUPS;
  protected readonly familyOf = familyOf;
  protected readonly formatNumber = formatNumber;
  protected readonly photoOf = photoOf;

  /** Guarda a posição do cursor no card para a luz e o leve deslocamento da foto. */
  protected track(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement;
    const box = el.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    el.style.setProperty('--mx', `${x * 100}%`);
    el.style.setProperty('--my', `${y * 100}%`);
    el.style.setProperty('--px', (x - 0.5).toFixed(3));
    el.style.setProperty('--py', (y - 0.5).toFixed(3));
  }

  /** / leva à busca; Esc limpa a busca. */
  protected onKey(event: KeyboardEvent): void {
    const input = this.search()?.nativeElement;
    if (!input) return;
    const typing = event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]');
    if (event.key === '/' && !typing) {
      event.preventDefault();
      input.focus();
      input.select();
    } else if (event.key === 'Escape' && event.target === input && this.query()) {
      this.query.set('');
    }
  }
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}
