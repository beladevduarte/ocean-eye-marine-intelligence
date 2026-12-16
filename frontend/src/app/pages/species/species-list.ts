import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { OceanEyeApi } from '../../core/api.service';
import { formatNumber } from '../../core/format';
import { photoOf } from '../../core/photos';
import { SpeciesGroup } from '../../core/models';
import { GROUPS, GROUP_ORDER, familyOf } from '../../core/taxonomy';
import { IucnBadge } from '../../shared/iucn-badge';
import { Silhouette } from '../../shared/silhouette';

@Component({
  selector: 'app-species-list',
  imports: [RouterLink, Silhouette, IucnBadge],
  templateUrl: './species-list.html',
  styleUrl: './species-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeciesList {
  private readonly api = inject(OceanEyeApi);

  protected readonly query = signal('');
  protected readonly group = signal<SpeciesGroup | null>(null);
  protected readonly threatenedOnly = signal(inject(ActivatedRoute).snapshot.queryParamMap.has('ameacadas'));

  /** O catálogo é pequeno: carrega uma vez e filtra no navegador, sem esperar a rede a cada tecla. */
  protected readonly species = rxResource({ stream: () => this.api.species() });

  protected readonly filtered = computed(() => {
    const term = normalize(this.query());
    return (this.species.value() ?? []).filter((s) =>
      (!this.group() || s.group === this.group()) &&
      (!this.threatenedOnly() || s.isThreatened) &&
      (!term || normalize(`${s.commonName} ${s.scientificName} ${s.commonNameEn}`).includes(term)));
  });

  protected readonly groupOptions = computed(() => {
    const present = new Set((this.species.value() ?? []).map((s) => s.group));
    return GROUP_ORDER.filter((g) => present.has(g)).map((g) => ({ id: g, label: GROUPS[g].plural }));
  });

  protected readonly GROUPS = GROUPS;
  protected readonly familyOf = familyOf;
  protected readonly formatNumber = formatNumber;
  protected readonly photoOf = photoOf;
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}
