import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { OceanEyeApi } from '../../core/api.service';
import { formatCoordinate, formatNumber } from '../../core/format';
import { ExpeditionStatus, NewExpedition, NewObservation, ObservationRecord } from '../../core/models';
import { familyOf } from '../../core/taxonomy';
import { IucnBadge } from '../../shared/iucn-badge';
import { Silhouette } from '../../shared/silhouette';

const when = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const dateOnly = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const STATUS_LABEL: Record<ExpeditionStatus, string> = {
  active: 'Em andamento',
  planned: 'Planejada',
  completed: 'Encerrada',
};

/** Erros de validação da API (ProblemDetails) em uma lista legível. */
export function problemMessages(error: unknown): string[] {
  if (error instanceof HttpErrorResponse) {
    const errors = error.error?.errors as Record<string, string[]> | undefined;
    if (errors) return Object.values(errors).flat();
    if (error.status === 401) return ['A API exige uma chave para gravar dados.'];
    if (error.status === 0) return ['Sem conexão com a API.'];
    return [error.error?.title ?? error.error?.detail ?? 'Não foi possível salvar.'];
  }
  return ['Não foi possível salvar.'];
}

function localInputValue(date: Date): string {
  const off = date.getTimezoneOffset();
  return new Date(date.getTime() - off * 60000).toISOString().slice(0, 16);
}

@Component({
  selector: 'app-expeditions',
  imports: [FormsModule, Silhouette, IucnBadge],
  templateUrl: './expeditions.html',
  styleUrl: './expeditions.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Expeditions {
  private readonly api = inject(OceanEyeApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly list = rxResource({ stream: () => this.api.expeditions() });
  protected readonly selectedId = signal<number | null>(null);
  protected readonly detail = rxResource({
    params: () => this.selectedId() ?? this.list.value()?.[0]?.id ?? null,
    stream: ({ params }) => this.api.expedition(params!),
  });
  protected readonly species = rxResource({ stream: () => this.api.species() });

  protected readonly current = computed(() => this.detail.value()?.expedition ?? null);
  protected readonly currentId = computed(() => this.selectedId() ?? this.list.value()?.[0]?.id ?? null);

  // Formulário de observação
  protected readonly logging = signal(false);
  protected readonly obs = signal<NewObservation & { localTime: string }>(this.emptyObservation());
  protected readonly obsErrors = signal<string[]>([]);
  protected readonly saving = signal(false);
  protected readonly justSaved = signal(false);

  // Formulário de nova missão
  protected readonly creating = signal(false);
  protected readonly draft = signal<NewExpedition & { equipmentText: string }>(this.emptyExpedition());
  protected readonly draftErrors = signal<string[]>([]);

  protected readonly STATUS_LABEL = STATUS_LABEL;
  protected readonly familyOf = familyOf;
  protected readonly fmt = {
    number: formatNumber,
    coord: formatCoordinate,
    when: (iso: string) => when.format(new Date(iso)),
    date: (iso: string | null) => (iso ? dateOnly.format(new Date(`${iso}T00:00:00Z`)) : '—'),
  };

  private readonly pickerEl = viewChild<ElementRef<HTMLDivElement>>('picker');
  private picker?: L.Map;
  private pin?: L.Marker;
  private readonly trackEl = viewChild<ElementRef<HTMLDivElement>>('track');
  private trackMap?: L.Map;
  private trackLayer = L.layerGroup();

  constructor() {
    effect(() => {
      const el = this.pickerEl();
      if (el && !this.picker) this.createPicker(el.nativeElement);
      if (!el && this.picker) {
        this.picker.remove();
        this.picker = undefined;
      }
    });

    effect(() => {
      const el = this.trackEl();
      const obs = this.detail.value()?.observations ?? [];
      if (el) this.drawTrack(el.nativeElement, obs);
    });

    this.destroyRef.onDestroy(() => {
      this.picker?.remove();
      this.trackMap?.remove();
    });
  }

  protected select(id: number): void {
    this.selectedId.set(id);
    this.logging.set(false);
  }

  protected patchObs(change: Partial<NewObservation & { localTime: string }>): void {
    this.obs.update((o) => ({ ...o, ...change }));
    if (change.latitude !== undefined || change.longitude !== undefined) this.movePin();
  }

  protected patchDraft(change: Partial<NewExpedition & { equipmentText: string }>): void {
    this.draft.update((d) => ({ ...d, ...change }));
  }

  protected saveObservation(): void {
    const id = this.currentId();
    if (!id) return;
    const { localTime, ...body } = this.obs();
    this.saving.set(true);
    this.obsErrors.set([]);
    this.api.addObservation(id, { ...body, observedAt: new Date(localTime).toISOString() }).subscribe({
      next: () => {
        this.saving.set(false);
        this.logging.set(false);
        this.justSaved.set(true);
        setTimeout(() => this.justSaved.set(false), 3000);
        this.obs.set(this.emptyObservation());
        this.detail.reload();
        this.list.reload();
      },
      error: (e) => {
        this.saving.set(false);
        this.obsErrors.set(problemMessages(e));
      },
    });
  }

  protected saveExpedition(): void {
    const { equipmentText, ...body } = this.draft();
    const equipment = equipmentText.split(',').map((x) => x.trim()).filter(Boolean);
    this.draftErrors.set([]);
    this.api.createExpedition({ ...body, endDate: body.endDate || null, equipment }).subscribe({
      next: ({ id }) => {
        this.creating.set(false);
        this.draft.set(this.emptyExpedition());
        this.list.reload();
        this.selectedId.set(id);
      },
      error: (e) => this.draftErrors.set(problemMessages(e)),
    });
  }

  protected setStatus(status: ExpeditionStatus): void {
    const id = this.currentId();
    if (!id) return;
    this.api.updateExpeditionStatus(id, status).subscribe(() => {
      this.detail.reload();
      this.list.reload();
    });
  }

  private emptyObservation(): NewObservation & { localTime: string } {
    return {
      speciesId: 0,
      observedAt: '',
      localTime: localInputValue(new Date()),
      latitude: -23.0,
      longitude: -42.0,
      individuals: 1,
      behavior: null,
      notes: null,
      observer: '',
      waterTemperatureC: null,
    };
  }

  private emptyExpedition(): NewExpedition & { equipmentText: string } {
    return {
      name: '',
      vessel: '',
      region: '',
      objective: '',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: null,
      equipment: [],
      equipmentText: '',
    };
  }

  /** Clique no mapa para marcar onde o animal foi visto. */
  private createPicker(el: HTMLDivElement): void {
    const o = this.obs();
    this.picker = L.map(el, { zoomControl: false, attributionControl: false }).setView([o.latitude, o.longitude], 6);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 12, className: 'ocean-tiles',
    }).addTo(this.picker);
    this.pin = L.marker([o.latitude, o.longitude], {
      icon: L.divIcon({ className: '', html: '<span class="pin"></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
    }).addTo(this.picker);
    this.picker.on('click', (e: L.LeafletMouseEvent) => {
      this.obs.update((x) => ({ ...x, latitude: +e.latlng.lat.toFixed(4), longitude: +e.latlng.lng.toFixed(4) }));
      this.pin?.setLatLng(e.latlng);
    });
  }

  private movePin(): void {
    const { latitude, longitude } = this.obs();
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) this.pin?.setLatLng([latitude, longitude]);
  }

  /** Trajeto da missão: observações ligadas na ordem em que aconteceram. */
  private drawTrack(el: HTMLDivElement, obs: ObservationRecord[]): void {
    if (!this.trackMap || this.trackMap.getContainer() !== el) {
      this.trackMap?.remove();
      this.trackMap = L.map(el, { zoomControl: false, attributionControl: false, scrollWheelZoom: false });
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 12, className: 'ocean-tiles',
      }).addTo(this.trackMap);
      this.trackLayer = L.layerGroup().addTo(this.trackMap);
    }

    this.trackLayer.clearLayers();
    const ordered = [...obs].sort((a, b) => a.observedAt.localeCompare(b.observedAt));
    const path = ordered.map((o) => [o.latitude, o.longitude] as L.LatLngTuple);

    if (path.length > 1) {
      L.polyline(path, { color: '#7cf5d6', weight: 2, dashArray: '6 6', opacity: 0.8, className: 'track-line' }).addTo(this.trackLayer);
    }
    for (const o of ordered) {
      L.circleMarker([o.latitude, o.longitude], {
        radius: 6, color: '#031020', weight: 2, fillColor: familyOf(o.group).color, fillOpacity: 1,
      }).bindTooltip(`${o.commonName} · ${o.individuals} ind.`, { className: 'ocean-tip' }).addTo(this.trackLayer);
    }

    if (path.length) this.trackMap.fitBounds(L.latLngBounds(path), { padding: [30, 30], maxZoom: 9 });
    else this.trackMap.setView([-15, -40], 4);
  }
}
