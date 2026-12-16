import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  numberAttribute,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import * as L from 'leaflet';
import { OceanEyeApi } from '../../core/api.service';
import { Logbook } from '../../core/logbook';
import { formatDepth, formatNumber, formatRecordDate } from '../../core/format';
import { Occurrence } from '../../core/models';
import { photoOf } from '../../core/photos';
import { GROUPS, STATUSES, STATUS_SCALE, familyOf } from '../../core/taxonomy';
import { IucnBadge } from '../../shared/iucn-badge';
import { Silhouette } from '../../shared/silhouette';
import { TrendChart } from '../../shared/trend-chart';

/** Escala da coluna d'água desenhada ao lado da ficha. */
const COLUMN_MAX_METERS = 2000;

@Component({
  selector: 'app-species-detail',
  imports: [RouterLink, Silhouette, IucnBadge, TrendChart],
  templateUrl: './species-detail.html',
  styleUrl: './species-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeciesDetail {
  readonly id = input.required({ transform: numberAttribute });

  private readonly api = inject(OceanEyeApi);
  protected readonly logbook = inject(Logbook);
  private readonly mapEl = viewChild<ElementRef<HTMLDivElement>>('map');

  protected readonly species = rxResource({ params: () => this.id(), stream: ({ params }) => this.api.speciesDetail(params) });
  protected readonly trends = rxResource({ params: () => this.id(), stream: ({ params }) => this.api.trends({ speciesId: params }) });
  protected readonly records = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.occurrences({ speciesId: params, limit: 1500 }),
  });

  protected readonly scale = STATUS_SCALE.map((s) => ({ id: s, ...STATUSES[s] }));
  protected readonly color = computed(() => {
    const s = this.species.value();
    return s ? familyOf(s.group).color : '#7fd6c2';
  });
  protected readonly photo = computed(() => {
    const s = this.species.value();
    return s ? photoOf(s.scientificName) : null;
  });
  private readonly viewer = viewChild<ElementRef<HTMLDialogElement>>('viewer');

  protected openViewer(): void {
    this.viewer()?.nativeElement.showModal();
  }

  /** Faixa de profundidade em % da coluna desenhada (0 a 2.000 m, escala raiz para caber o raso). */
  protected readonly depthBand = computed(() => {
    const s = this.species.value();
    if (!s || s.minDepthMeters === null || s.maxDepthMeters === null) return null;
    const pos = (m: number) => Math.sqrt(Math.min(m, COLUMN_MAX_METERS) / COLUMN_MAX_METERS) * 100;
    const top = pos(s.minDepthMeters);
    return { top, height: Math.max(1.5, pos(s.maxDepthMeters) - top), beyond: s.maxDepthMeters > COLUMN_MAX_METERS };
  });

  protected readonly columnTicks = [0, 50, 200, 500, 1000, 2000].map((m) => ({
    m,
    top: Math.sqrt(m / COLUMN_MAX_METERS) * 100,
  }));

  protected readonly GROUPS = GROUPS;
  protected readonly fmt = { formatNumber, formatDepth, formatRecordDate };

  private map?: L.Map;
  private layer = L.layerGroup();

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => {
      const el = this.mapEl();
      const items = this.records.value();
      if (!el || !items) return;
      this.drawMap(el.nativeElement, items);
    });
    afterNextRender(() => destroyRef.onDestroy(() => this.map?.remove()));
  }

  private drawMap(el: HTMLDivElement, items: Occurrence[]): void {
    if (!this.map) {
      this.map = L.map(el, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 10,
        attribution: '&copy; Esri, GEBCO, NOAA · OBIS',
        className: 'ocean-tiles',
      }).addTo(this.map);
      L.control.zoom({ position: 'bottomright' }).addTo(this.map);
      this.layer.addTo(this.map);
    }

    this.layer.clearLayers();
    const color = this.color();
    for (const o of items) {
      L.circleMarker([o.latitude, o.longitude], {
        radius: 4,
        color: '#031020',
        weight: 1,
        fillColor: color,
        fillOpacity: 0.85,
      })
        .bindTooltip(`${formatRecordDate(o.eventDate, o.year)} · ${formatDepth(o.depthMeters)}`, { className: 'ocean-tip' })
        .addTo(this.layer);
    }

    if (items.length > 0) {
      this.map.fitBounds(L.latLngBounds(items.map((o) => [o.latitude, o.longitude] as L.LatLngTuple)), { padding: [24, 24], maxZoom: 7 });
    } else {
      this.map.fitBounds([[-34, -54], [5, -30]]);
    }
  }
}
