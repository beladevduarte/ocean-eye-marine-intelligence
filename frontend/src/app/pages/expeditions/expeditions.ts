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
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { OceanEyeApi } from '../../core/api.service';
import { AccessKey } from '../../core/access-key';
import { FieldSync, QueuedObservation, newClientId } from '../../core/field-sync';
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

/** Checagem no aparelho antes de guardar: o servidor valida de novo, mas sem sinal a resposta demoraria horas. */
export function localProblems(o: Pick<NewObservation, 'speciesId' | 'latitude' | 'longitude' | 'individuals' | 'observer' | 'waterTemperatureC' | 'equipment'> & Partial<Pick<NewObservation, 'behavior' | 'notes'>>, localTime: string, now = new Date()): string[] {
  const problems: string[] = [];
  if (!o.speciesId) problems.push('Escolha a espécie.');
  const when = new Date(localTime);
  if (!localTime || Number.isNaN(when.getTime())) problems.push('Informe data e hora.');
  else if (when.getTime() > now.getTime() + 5 * 60_000) problems.push('A observação não pode estar no futuro.');
  if (!Number.isFinite(o.latitude) || o.latitude < -90 || o.latitude > 90 || !Number.isFinite(o.longitude) || o.longitude < -180 || o.longitude > 180)
    problems.push('Latitude entre -90 e 90, longitude entre -180 e 180.');
  if (!Number.isInteger(o.individuals) || o.individuals < 1 || o.individuals > 10_000) problems.push('Informe entre 1 e 10.000 indivíduos.');
  if (!o.observer.trim() || o.observer.length > 60) problems.push('Informe quem observou (até 60 caracteres).');
  if (o.waterTemperatureC !== null && (o.waterTemperatureC < -3 || o.waterTemperatureC > 40)) problems.push('Temperatura da água fora do intervalo físico (-3 a 40 °C).');
  if ((o.equipment ?? '').length > 120) problems.push('Equipamento com até 120 caracteres.');
  if ((o.behavior ?? '').length > 200) problems.push('Comportamento com até 200 caracteres.');
  if ((o.notes ?? '').length > 2000) problems.push('Notas com até 2.000 caracteres.');
  return problems;
}

/** Registro ainda na fila, no formato do diário, para aparecer no trajeto. */
function asRecord(q: QueuedObservation): ObservationRecord {
  return {
    ...q.body, id: -1, commonName: q.speciesName, scientificName: '', group: q.group, status: 'dataDeficient',
    clientId: q.clientId,
  };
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

  protected readonly sync = inject(FieldSync);
  protected readonly access = inject(AccessKey);

  // Leituras passam pelo cache do aparelho: sem sinal, a tela abre com o último dado recebido.
  protected readonly list = rxResource({ stream: () => this.sync.cached('expeditions', this.api.expeditions()) });
  protected readonly selectedId = signal<number | null>(null);
  protected readonly detail = rxResource({
    // undefined, e não null, enquanto a lista carrega: só assim o resource espera em vez de pedir /expeditions/null.
    params: () => this.selectedId() ?? this.list.value()?.[0]?.id ?? undefined,
    stream: ({ params }) => this.sync.cached(`expedition:${params}`, this.api.expedition(params)),
  });
  protected readonly species = rxResource({ stream: () => this.sync.cached('species', this.api.species()) });

  /** Registros desta missão ainda no aparelho (esperando sinal ou recusados). */
  protected readonly queued = computed(() => this.sync.queue.items().filter((i) => i.expeditionId === this.currentId()));
  protected readonly locating = signal(false);
  protected readonly gpsNote = signal<string | null>(null);
  protected readonly savedNote = signal<string | null>(null);

  protected readonly current = computed(() => this.detail.value()?.expedition ?? null);
  protected readonly currentId = computed(() => this.selectedId() ?? this.list.value()?.[0]?.id ?? null);

  // Formulário de observação
  protected readonly logging = signal(false);
  protected readonly obs = signal<NewObservation & { localTime: string }>(this.emptyObservation());
  protected readonly obsErrors = signal<string[]>([]);
  protected readonly saving = signal(false);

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
      const waiting = this.queued().filter((q) => !obs.some((o) => o.clientId === q.clientId)).map(asRecord);
      if (el) this.drawTrack(el.nativeElement, [...obs, ...waiting]);
    });

    // Cada registro que sobe da fila atualiza a missão e a lista.
    this.sync.sent.pipe(takeUntilDestroyed()).subscribe(() => {
      this.detail.reload();
      this.list.reload();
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

  /**
   * Grava primeiro no aparelho e depois tenta enviar. Com sinal, vai na hora; sem sinal, fica na
   * fila desta missão e sobe sozinho quando a conexão voltar.
   */
  protected async saveObservation(): Promise<void> {
    const id = this.currentId();
    if (!id) return;
    const { localTime, ...form } = this.obs();
    const problems = localProblems(form, localTime);
    this.obsErrors.set(problems);
    if (problems.length) return;

    const species = this.species.value()?.find((s) => s.id === form.speciesId);
    const body = { ...form, clientId: newClientId(), observedAt: new Date(localTime).toISOString() };
    this.saving.set(true);
    const result = await this.sync.record(id, body, species?.commonName ?? 'Espécie', species?.group ?? 'fish');
    this.saving.set(false);
    this.logging.set(false);
    // Guarda observador e equipamento para o próximo registro: no barco é quase sempre a mesma pessoa.
    this.obs.set({ ...this.emptyObservation(), observer: form.observer, equipment: form.equipment });
    this.savedNote.set(result === 'sent'
      ? 'Avistamento enviado. Ele já aparece no mapa de biodiversidade.'
      : 'Sem sinal agora: o avistamento ficou guardado neste aparelho e vai para o servidor quando a conexão voltar.');
    setTimeout(() => this.savedNote.set(null), 6000);
  }

  /** GPS do próprio aparelho. Funciona sem internet: a posição vem dos satélites, não da rede. */
  protected useGps(): void {
    if (!('geolocation' in navigator)) {
      this.gpsNote.set('Este aparelho não informa a localização.');
      return;
    }
    this.locating.set(true);
    this.gpsNote.set(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.locating.set(false);
        this.patchObs({ latitude: +pos.coords.latitude.toFixed(5), longitude: +pos.coords.longitude.toFixed(5) });
        this.picker?.setView([pos.coords.latitude, pos.coords.longitude], Math.max(this.picker.getZoom(), 8));
        this.gpsNote.set(`Posição do GPS, precisão de ${Math.round(pos.coords.accuracy)} m.`);
      },
      (err) => {
        this.locating.set(false);
        this.gpsNote.set(err.code === err.PERMISSION_DENIED
          ? 'Permissão de localização negada. Informe a posição à mão ou clique no mapa.'
          : 'Não foi possível obter o GPS agora. Informe a posição à mão ou clique no mapa.');
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
  }

  protected retryQueued(item: QueuedObservation): void {
    void this.sync.retry(item.clientId);
  }

  protected discardQueued(item: QueuedObservation): void {
    if (confirm(`Descartar o registro de ${item.speciesName}? Ele ainda não foi para o servidor e será apagado deste aparelho.`)) {
      void this.sync.discard(item.clientId);
    }
  }

  /** Guarda a chave e já tenta enviar o que estava esperando por ela. */
  protected saveKey(key: string): void {
    this.access.save(key);
    this.draftErrors.set([]);
    void this.sync.queue.flush();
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
      equipment: null,
      clientId: '',
    };
  }

  private emptyExpedition(): NewExpedition & { equipmentText: string } {
    return {
      name: '',
      vessel: '',
      region: '',
      objective: '',
      startDate: localInputValue(new Date()).slice(0, 10),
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
      // Ainda na fila do aparelho: ponto vazado, para não parecer já gravado no servidor.
      const waiting = o.id === -1;
      L.circleMarker([o.latitude, o.longitude], {
        radius: 6, color: waiting ? familyOf(o.group).color : '#031020', weight: 2, dashArray: waiting ? '3 3' : undefined,
        fillColor: familyOf(o.group).color, fillOpacity: waiting ? 0.15 : 1,
      }).bindTooltip(`${o.commonName} · ${o.individuals} ind.${waiting ? ' · aguardando sinal' : ''}`, { className: 'ocean-tip' }).addTo(this.trackLayer);
    }

    if (path.length) this.trackMap.fitBounds(L.latLngBounds(path), { padding: [30, 30], maxZoom: 9 });
    else this.trackMap.setView([-15, -40], 4);
  }
}
