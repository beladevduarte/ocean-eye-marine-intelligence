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
import * as L from 'leaflet';
import { OceanEyeApi } from '../../core/api.service';
import { SimulatedMetric, StationSnapshot } from '../../core/models';
import { ChartPoint, LineChart } from '../../shared/line-chart';

const day = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const full = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });
const hour = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const dayHour = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Faixa do termômetro: 18 °C (ressurgência) a 31 °C (equatorial quente). */
const THERMO = { min: 18, max: 31 };

@Component({
  selector: 'app-oceanography',
  imports: [LineChart],
  templateUrl: './oceanography.html',
  styleUrl: './oceanography.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Oceanography {
  private readonly api = inject(OceanEyeApi);
  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('map');

  protected readonly stations = rxResource({ stream: () => this.api.stations() });
  protected readonly selectedId = signal('abrolhos');
  protected readonly metric = signal<SimulatedMetric>('dissolvedOxygen');

  protected readonly selected = computed(() =>
    this.stations.value()?.find((s) => s.id === this.selectedId()) ?? null);

  protected readonly sst = rxResource({ params: () => this.selectedId(), stream: ({ params }) => this.api.sst(params, 30) });
  protected readonly telemetry = rxResource({
    params: () => ({ id: this.selectedId(), metric: this.metric() }),
    stream: ({ params }) => this.api.telemetry(params.id, params.metric, 48),
  });

  protected readonly sstPoints = computed<ChartPoint[]>(() =>
    (this.sst.value()?.readings ?? []).map((r) => {
      const d = new Date(`${r.date}T12:00:00Z`);
      return { label: day.format(d), title: full.format(d), value: r.temperatureC };
    }));

  protected readonly telemetryPoints = computed<ChartPoint[]>(() =>
    (this.telemetry.value()?.points ?? []).map((p) => {
      const d = new Date(p.timestamp);
      return { label: hour.format(d), title: dayHour.format(d), value: p.value };
    }));

  /** Altura do mercúrio no termômetro, em %. */
  protected readonly thermoLevel = computed(() => {
    const t = this.selected()?.seaSurfaceTemperature?.value;
    if (t === undefined) return 0;
    return Math.min(100, Math.max(4, ((t - THERMO.min) / (THERMO.max - THERMO.min)) * 100));
  });

  protected readonly sstTrend = computed(() => {
    const r = this.sst.value()?.readings ?? [];
    if (r.length < 8) return null;
    const delta = r[r.length - 1].temperatureC - r[r.length - 8].temperatureC;
    return { delta, label: `${delta >= 0 ? '+' : ''}${delta.toFixed(1)} °C em 7 dias` };
  });

  protected readonly formatDate = (iso: string) => full.format(new Date(`${iso}T12:00:00Z`));

  private map?: L.Map;
  private markers = new Map<string, L.Marker>();

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.map = L.map(this.mapEl().nativeElement, { zoomControl: false, scrollWheelZoom: false, attributionControl: true });
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 10, attribution: '&copy; Esri, GEBCO, NOAA', className: 'ocean-tiles',
      }).addTo(this.map);
      L.control.zoom({ position: 'bottomright' }).addTo(this.map);
      this.map.fitBounds([[-30, -50], [2, -28]]);
      this.drawStations(this.stations.value() ?? []);
      destroyRef.onDestroy(() => this.map?.remove());
    });

    effect(() => this.drawStations(this.stations.value() ?? []));
    effect(() => {
      const id = this.selectedId();
      for (const [key, marker] of this.markers) marker.getElement()?.classList.toggle('active', key === id);
    });
  }

  protected select(id: string): void {
    this.selectedId.set(id);
    const s = this.stations.value()?.find((x) => x.id === id);
    if (s) this.map?.flyTo([s.latitude, s.longitude], 6, { duration: 1.4 });
  }

  private drawStations(stations: StationSnapshot[]): void {
    if (!this.map) return;
    for (const m of this.markers.values()) m.remove();
    this.markers.clear();

    for (const s of stations) {
      const t = s.seaSurfaceTemperature?.value;
      const marker = L.marker([s.latitude, s.longitude], {
        icon: L.divIcon({
          className: '',
          html: `<span class="buoy"><i></i><b>${t !== undefined ? t.toFixed(1) + '°' : '—'}</b></span>`,
          iconSize: [56, 56],
          iconAnchor: [28, 28],
        }),
        title: s.name,
      })
        .on('click', () => this.select(s.id))
        .addTo(this.map);
      marker.getElement()?.classList.toggle('active', s.id === this.selectedId());
      this.markers.set(s.id, marker);
    }
  }
}
