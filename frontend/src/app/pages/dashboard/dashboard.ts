import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { OceanEyeApi } from '../../core/api.service';
import { formatCoordinate, formatDepth, formatNumber, formatRecordDate, yearsAgo } from '../../core/format';
import { Hotspot } from '../../core/models';
import { GROUPS, familyOf } from '../../core/taxonomy';
import { CountUp } from '../../shared/count-up';
import { IucnBadge } from '../../shared/iucn-badge';
import { Silhouette } from '../../shared/silhouette';
import { TrendChart } from '../../shared/trend-chart';
import { Sonar } from './sonar';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, CountUp, Sonar, TrendChart, Silhouette, IucnBadge],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  private readonly api = inject(OceanEyeApi);
  private readonly router = inject(Router);

  protected readonly summary = rxResource({ stream: () => this.api.summary() });
  protected readonly hotspots = rxResource({ stream: () => this.api.hotspots({ cellSize: 1, top: 40 }) });
  protected readonly trends = rxResource({ stream: () => this.api.trends({ fromYear: 1980 }) });
  protected readonly latest = rxResource({ stream: () => this.api.occurrences({ limit: 7 }) });
  protected readonly threatened = rxResource({ stream: () => this.api.species({ threatenedOnly: true }) });

  protected readonly alerts = rxResource({ stream: () => this.api.alerts() });

  protected readonly severityLabel = { critical: 'crítico', warning: 'atenção', info: 'informativo' };
  protected readonly originLabel = { measured: 'Medido · NOAA', simulated: 'Simulado', field: 'Campo', demo: 'Demonstração' };
  protected readonly originClass = { measured: 'obis', simulated: 'simulated', field: 'expedition', demo: 'simulated' };

  protected readonly focused = signal<Hotspot | null>(null);

  protected readonly groups = computed(() => {
    const byGroup = this.summary.value()?.byGroup ?? [];
    const max = Math.max(1, ...byGroup.map((g) => g.records));
    return byGroup.map((g) => ({
      ...g,
      label: GROUPS[g.group].plural,
      share: g.records / max,
      color: familyOf(g.group).color,
    }));
  });

  protected readonly mostRecorded = computed(() =>
    [...(this.threatened.value() ?? [])].sort((a, b) => b.occurrenceCount - a.occurrenceCount).slice(0, 4));

  protected readonly fmt = { formatNumber, formatRecordDate, formatDepth, formatCoordinate, yearsAgo };
  protected readonly GROUPS = GROUPS;
  protected readonly familyOf = familyOf;

  protected openHotspot(h: Hotspot): void {
    this.router.navigate(['/mapa'], {
      queryParams: { bbox: [h.minLon, h.minLat, h.maxLon, h.maxLat].join(',') },
    });
  }
}
