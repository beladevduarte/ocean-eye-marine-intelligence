import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import * as L from 'leaflet';
import { OceanEyeApi } from '../../core/api.service';
import { formatCoordinate, formatDepth, formatNumber, formatRecordDate, yearsAgo } from '../../core/format';
import { Occurrence } from '../../core/models';
import { FAMILIES, Family, familyOf } from '../../core/taxonomy';
import { IucnBadge } from '../../shared/iucn-badge';

const LIMIT = 3000;
const BRAZIL_COAST: L.LatLngBoundsExpression = [[-34, -54], [5, -30]];

@Component({
  selector: 'app-biodiversity-map',
  imports: [FormsModule, RouterLink, IucnBadge],
  templateUrl: './biodiversity-map.html',
  styleUrl: './biodiversity-map.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BiodiversityMap {
  private readonly api = inject(OceanEyeApi);
  private readonly route = inject(ActivatedRoute);
  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('map');

  protected readonly families = FAMILIES;
  protected readonly fmt = { formatNumber, formatRecordDate, formatDepth, formatCoordinate, yearsAgo };

  // Filtros
  protected readonly activeFamilies = signal<Set<Family>>(new Set(FAMILIES.map((f) => f.id)));
  protected readonly speciesId = signal<number | null>(
    Number(this.route.snapshot.queryParamMap.get('especie')) || null,
  );
  protected readonly fromYear = signal<number | null>(null);
  protected readonly toYear = signal<number | null>(null);
  protected readonly bbox = signal<string | null>(this.route.snapshot.queryParamMap.get('bbox'));
  protected readonly showHotspots = signal(true);
  protected readonly selected = signal<Occurrence | null>(null);

  protected readonly species = rxResource({ stream: () => this.api.species() });

  private readonly filter = computed(() => ({
    speciesId: this.speciesId(),
    fromYear: this.fromYear(),
    toYear: this.toYear(),
    bbox: this.bbox(),
  }));

  protected readonly occurrences = rxResource({
    params: () => this.filter(),
    stream: ({ params }) => this.api.occurrences({ ...params, limit: LIMIT }),
  });

  protected readonly hotspots = rxResource({
    params: () => this.filter(),
    stream: ({ params }) => this.api.hotspots({ ...params, cellSize: 0.5, top: 60 }),
  });

  protected readonly visible = computed(() => {
    const active = this.activeFamilies();
    return (this.occurrences.value() ?? []).filter((o) => active.has(familyOf(o.group).id));
  });

  protected readonly counts = computed(() => {
    const counts = new Map<Family, number>();
    for (const o of this.occurrences.value() ?? []) {
      const f = familyOf(o.group).id;
      counts.set(f, (counts.get(f) ?? 0) + 1);
    }
    return counts;
  });

  protected readonly atLimit = computed(() => (this.occurrences.value()?.length ?? 0) >= LIMIT);

  private map?: L.Map;
  private markerLayer = L.layerGroup();
  private hotspotLayer = L.layerGroup();
  private selectionLayer = L.layerGroup();

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      this.map = this.createMap();
      destroyRef.onDestroy(() => this.map?.remove());
    });

    effect(() => this.renderMarkers(this.visible()));
    effect(() => this.renderHotspots(this.showHotspots() ? (this.hotspots.value() ?? []) : []));
    effect(() => this.renderSelection(this.selected()));
  }

  protected toggleFamily(id: Family): void {
    const next = new Set(this.activeFamilies());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.activeFamilies.set(next);
  }

  protected searchThisArea(): void {
    if (!this.map) return;
    const b = this.map.getBounds();
    const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
    this.bbox.set([
      clamp(b.getWest(), -180, 180), clamp(b.getSouth(), -90, 90),
      clamp(b.getEast(), -180, 180), clamp(b.getNorth(), -90, 90),
    ].map((v) => v.toFixed(3)).join(','));
  }

  protected clearArea(): void {
    this.bbox.set(null);
    this.map?.flyToBounds(BRAZIL_COAST, { duration: 1.2 });
  }

  protected toNumber(value: string): number | null {
    const n = Number.parseInt(value, 10);
    return Number.isFinite(n) ? n : null;
  }

  private createMap(): L.Map {
    const map = L.map(this.mapEl().nativeElement, {
      zoomControl: false,
      minZoom: 3,
      worldCopyJump: true,
      preferCanvas: false,
    });

    // Batimetria da Esri (GEBCO, NOAA): o relevo do fundo do mar é o próprio mapa base.
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 13,
      attribution: 'Batimetria &copy; Esri, GEBCO, NOAA, National Geographic · Registros: <a href="https://obis.org">OBIS</a>',
      className: 'ocean-tiles',
    }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 13,
      className: 'ocean-labels',
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map);

    this.hotspotLayer.addTo(map);
    this.markerLayer.addTo(map);
    this.selectionLayer.addTo(map);

    const bbox = this.bbox();
    const parts = bbox?.split(',').map(Number);
    if (parts?.length === 4 && parts.every(Number.isFinite)) {
      map.fitBounds([[parts[1], parts[0]], [parts[3], parts[2]]], { padding: [40, 40] });
    } else {
      map.fitBounds(BRAZIL_COAST);
    }

    map.on('click', () => this.selected.set(null));

    // Mapa pronto: desenha o que já chegou da API.
    queueMicrotask(() => {
      this.renderMarkers(this.visible());
      this.renderHotspots(this.showHotspots() ? (this.hotspots.value() ?? []) : []);
    });
    return map;
  }

  private renderMarkers(items: Occurrence[]): void {
    if (!this.map) return;
    this.markerLayer.clearLayers();

    for (const o of items) {
      const family = familyOf(o.group);
      const marker = L.marker([o.latitude, o.longitude], {
        icon: L.divIcon({
          className: '',
          html: `<span class="mk mk-${family.shape}" style="--c:${family.color}"></span>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        }),
        keyboard: false,
        riseOnHover: true,
      });

      marker.bindTooltip(
        `<strong>${escapeHtml(o.commonName)}</strong><br>${formatRecordDate(o.eventDate, o.year)}`,
        { className: 'ocean-tip', direction: 'top', offset: [0, -8] },
      );
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        this.selected.set(o);
      });
      marker.addTo(this.markerLayer);
    }
  }

  private renderHotspots(spots: { minLat: number; minLon: number; maxLat: number; maxLon: number; intensity: number; records: number; distinctSpecies: number }[]): void {
    if (!this.map) return;
    this.hotspotLayer.clearLayers();

    for (const h of spots) {
      // Sequencial em um só tom: mais opaco = mais registros.
      L.rectangle([[h.minLat, h.minLon], [h.maxLat, h.maxLon]], {
        stroke: true,
        color: '#4fd8ff',
        weight: 1,
        opacity: 0.25 + h.intensity * 0.5,
        fillColor: '#4fd8ff',
        fillOpacity: 0.06 + h.intensity * 0.32,
        className: 'hotspot-cell',
        interactive: true,
      })
        .bindTooltip(`${formatNumber(h.records)} registros · ${h.distinctSpecies} espécies`, { className: 'ocean-tip', sticky: true })
        .addTo(this.hotspotLayer);
    }
  }

  private renderSelection(o: Occurrence | null): void {
    if (!this.map) return;
    this.selectionLayer.clearLayers();
    if (!o) return;

    L.marker([o.latitude, o.longitude], {
      icon: L.divIcon({ className: '', html: '<span class="ping"><i></i><i></i><i></i></span>', iconSize: [80, 80], iconAnchor: [40, 40] }),
      interactive: false,
    }).addTo(this.selectionLayer);

    if (!this.map.getBounds().pad(-0.2).contains([o.latitude, o.longitude])) {
      this.map.panTo([o.latitude, o.longitude]);
    }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
