import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  viewChildren,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { OceanEyeApi } from '../../core/api.service';
import { DepthState, zoneName } from '../../core/depth';
import { formatCoordinate, formatDepth, formatNumber, formatRecordDate } from '../../core/format';
import { Hotspot } from '../../core/models';
import { photoOf } from '../../core/photos';
import { GROUPS, familyOf } from '../../core/taxonomy';
import { STATIONS } from '../../layout/shell';
import { CountUp } from '../../shared/count-up';
import { IucnBadge } from '../../shared/iucn-badge';
import { Silhouette } from '../../shared/silhouette';
import { TrendChart } from '../../shared/trend-chart';
import { Sonar } from './sonar';

/** Onde fica a linha d'água na primeira tela, como fração da altura da janela. */
const WATERLINE = 0.66;

/** Profundidade de cada camada do painel, na ordem em que aparecem. */
export const LAYERS = [
  { id: 'agora', depth: 10 },
  { id: 'numeros', depth: 40 },
  { id: 'onde', depth: 120 },
  { id: 'tempo', depth: 250 },
  { id: 'diario', depth: 500 },
  { id: 'atencao', depth: 1000 },
] as const;

/**
 * Converte a rolagem em profundidade: 0 m no topo e, a partir daí, interpolação linear
 * entre as camadas, cada uma "chegando" quando seu topo passa de 40% da tela.
 */
export function depthAt(scroll: number, anchors: { at: number; depth: number }[]): number {
  const points = [{ at: 0, depth: 0 }, ...anchors];
  if (scroll <= 0) return 0;
  for (let i = 1; i < points.length; i++) {
    if (scroll <= points[i].at) {
      const a = points[i - 1];
      const b = points[i];
      const f = (scroll - a.at) / Math.max(1, b.at - a.at);
      return a.depth + (b.depth - a.depth) * f;
    }
  }
  return points[points.length - 1].depth;
}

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
  private readonly depth = inject(DepthState);
  private readonly layers = viewChildren<ElementRef<HTMLElement>>('layer');

  protected readonly summary = rxResource({ stream: () => this.api.summary() });
  protected readonly hotspots = rxResource({ stream: () => this.api.hotspots({ cellSize: 1, top: 40 }) });
  protected readonly trends = rxResource({ stream: () => this.api.trends({ fromYear: 1980 }) });
  protected readonly latest = rxResource({ stream: () => this.api.occurrences({ limit: 6 }) });
  protected readonly threatened = rxResource({ stream: () => this.api.species({ threatenedOnly: true }) });
  protected readonly alerts = rxResource({ stream: () => this.api.alerts() });

  protected readonly severityLabel = { critical: 'Crítico', warning: 'Atenção', info: 'Aviso' };
  protected readonly originLabel = { measured: 'Medido · NOAA', simulated: 'Simulado', field: 'Campo', demo: 'Demonstração' };
  protected readonly originClass = { measured: 'obis', simulated: 'simulated', field: 'expedition', demo: 'simulated' };

  /** Os módulos boiam na linha d'água como atalhos. */
  protected readonly buoys = STATIONS.filter((s) => s.path !== '/painel');
  protected readonly zones = Object.fromEntries(LAYERS.map((l) => [l.id, { depth: l.depth, zone: zoneName(l.depth) }]));

  protected readonly groups = computed(() => {
    const byGroup = this.summary.value()?.byGroup ?? [];
    const max = Math.max(1, ...byGroup.map((g) => g.records));
    return byGroup.map((g) => ({ ...g, label: GROUPS[g.group].plural, share: g.records / max, color: familyOf(g.group).color }));
  });

  protected readonly watchList = computed(() =>
    [...(this.threatened.value() ?? [])]
      .sort((a, b) => b.occurrenceCount - a.occurrenceCount)
      .slice(0, 6)
      .map((s) => ({ ...s, photo: photoOf(s.scientificName) })));

  protected readonly fmt = { formatNumber, formatRecordDate, formatDepth, formatCoordinate };
  protected readonly familyOf = familyOf;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.depth.waterline.set(WATERLINE);
    this.depth.set(0);

    afterNextRender(() => {
      let ticking = false;
      const update = () => {
        ticking = false;
        const vh = window.innerHeight;
        const y = window.scrollY;
        const anchors = this.layers().map((el, i) => ({
          at: el.nativeElement.getBoundingClientRect().top + y - vh * 0.4,
          depth: LAYERS[i].depth,
        }));
        this.depth.waterline.set(Math.max(0, WATERLINE - y / vh));
        this.depth.set(depthAt(y, anchors));
      };
      const onScroll = () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll, { passive: true });
      update();
      destroyRef.onDestroy(() => {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onScroll);
        this.depth.waterline.set(0);
      });
    });
  }

  protected dive(): void {
    this.layers()[0]?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected openHotspot(h: Hotspot): void {
    this.router.navigate(['/mapa'], { queryParams: { bbox: [h.minLon, h.minLat, h.maxLon, h.maxLat].join(',') } });
  }
}
