import {
  ExpeditionDetail,
  ExpeditionStatus,
  ExpeditionSummary,
  Hotspot,
  IngestionReport,
  NewExpedition,
  NewObservation,
  ObservationRecord,
  OceanAlert,
  Occurrence,
  SimulatedMetric,
  SpeciesDetail,
  SpeciesGroup,
  SpeciesSummary,
  SstSeries,
  StationSnapshot,
  Summary,
  TelemetrySeries,
  YearCount,
} from '../core/models';

/**
 * A API inteira rodando no navegador, para a demonstração online (GitHub Pages), que não tem servidor.
 * Os dados de leitura vêm de um retrato tirado da API de verdade (`scripts/demo-snapshot.mjs`): registros
 * do OBIS e temperatura da NOAA reais, telemetria simulada e marcada assim. Filtros, mapa de calor,
 * tendências e fichas são recalculados aqui com as mesmas regras do backend em C#.
 * As missões e os avistamentos criados na demonstração ficam só no navegador de quem usa.
 */
export interface DemoSnapshot {
  takenAt: string;
  summary: Summary;
  species: SpeciesSummary[];
  speciesDetails: Record<string, SpeciesDetail>;
  occurrences: Occurrence[];
  stations: StationSnapshot[];
  sst: Record<string, SstSeries>;
  telemetry: Record<string, Record<SimulatedMetric, TelemetrySeries>>;
  alerts: OceanAlert[];
  ingestionRuns: IngestionReport[];
  expeditions: ExpeditionDetail[];
}

export interface DemoRequest {
  method: string;
  /** Caminho depois de `/api/v1`, como `/species/3`. */
  path: string;
  params: Record<string, string>;
  body?: unknown;
}

export interface DemoResponse {
  status: number;
  body: unknown;
}

/** Mesmo formato de erro da API (ValidationProblem / Problem). */
export class DemoError extends Error {
  constructor(
    readonly status: number,
    readonly error: unknown,
  ) {
    super(`HTTP ${status}`);
  }
}

export interface DemoStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type StoredExpedition = Omit<ExpeditionSummary, 'observations' | 'individuals' | 'speciesObserved'>;
type StoredObservation = Omit<ObservationRecord, 'commonName' | 'scientificName' | 'group' | 'status'> & { expeditionId: number };

interface DemoState {
  version: 1;
  expeditions: StoredExpedition[];
  observations: StoredObservation[];
}

export const STATE_KEY = 'ocean-eye.demo';
const MAX_LIMIT = 5000;
const GROUPS: SpeciesGroup[] = ['whale', 'dolphin', 'shark', 'ray', 'seaTurtle', 'sirenian', 'fish', 'seabird'];
const STATUS_ORDER: Record<ExpeditionStatus, number> = { active: 0, planned: 1, completed: 2 };

const invalid = (errors: Record<string, string[]>) =>
  new DemoError(400, { title: 'One or more validation errors occurred.', status: 400, errors });
const notFound = () => new DemoError(404, { title: 'Not Found', status: 404 });
const dateOnly = (iso: string) => iso.slice(0, 10);

export class DemoBackend {
  private state: DemoState;

  constructor(
    private readonly snapshot: DemoSnapshot,
    private readonly storage: DemoStorage,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.state = this.load();
  }

  handle(request: DemoRequest): DemoResponse {
    const { method, params } = request;
    const parts = request.path.split('/').filter(Boolean);
    const id = Number(parts[1]);
    const ok = (body: unknown, status = 200): DemoResponse => ({ status, body });

    if (method === 'GET') {
      switch (parts[0]) {
        case 'species':
          return parts.length === 1 ? ok(this.speciesList(params)) : ok(this.speciesDetail(id));
        case 'occurrences':
          return ok(this.occurrenceList(params));
        case 'insights':
          if (parts[1] === 'summary') return ok(this.summary());
          if (parts[1] === 'hotspots') return ok(this.hotspots(params));
          if (parts[1] === 'trends') return ok(this.trends(params));
          break;
        case 'ingestion':
          return ok(this.snapshot.ingestionRuns);
        case 'oceanography':
          return ok(this.oceanography(parts, params));
        case 'alerts':
          return ok(this.snapshot.alerts);
        case 'expeditions':
          return parts.length === 1 ? ok(this.expeditionList()) : ok(this.expeditionDetail(id));
      }
    }
    if (method === 'POST' && parts[0] === 'expeditions') {
      if (parts.length === 1) return ok(this.createExpedition(request.body as NewExpedition), 201);
      if (parts[2] === 'observations') return this.addObservation(id, request.body as NewObservation);
    }
    if (method === 'PATCH' && parts[0] === 'expeditions' && parts[2] === 'status') {
      this.updateStatus(id, (request.body as { status: ExpeditionStatus }).status);
      return ok(null, 204);
    }
    throw notFound();
  }

  // ---- Catálogo e ocorrências -------------------------------------------------------------------

  /** Registros do OBIS do retrato mais os avistamentos das missões, como o backend faz. */
  allOccurrences(): Occurrence[] {
    const byId = new Map(this.snapshot.species.map((s) => [s.id, s]));
    const expeditions = new Map(this.state.expeditions.map((e) => [e.id, e]));
    const field = this.state.observations.map((o): Occurrence => {
      const species = byId.get(o.speciesId)!;
      const expedition = expeditions.get(o.expeditionId)!;
      return {
        id: `obs-${o.id}`,
        speciesId: o.speciesId,
        scientificName: species.scientificName,
        commonName: species.commonName,
        group: species.group,
        status: species.status,
        latitude: o.latitude,
        longitude: o.longitude,
        eventDate: dateOnly(o.observedAt),
        year: new Date(o.observedAt).getUTCFullYear(),
        depthMeters: null,
        individualCount: o.individuals,
        source: 'expedition',
        basisOfRecord: 'HumanObservation',
        datasetName: expedition.isDemo ? `${expedition.name} (demonstração)` : expedition.name,
        institution: expedition.vessel,
      };
    });
    return [...this.snapshot.occurrences, ...field];
  }

  private filter(params: Record<string, string>): Occurrence[] {
    const errors: Record<string, string[]> = {};
    let items = this.allOccurrences();
    const num = (key: string) => (params[key] !== undefined ? Number(params[key]) : null);

    const speciesId = num('speciesId');
    const fromYear = num('fromYear');
    const toYear = num('toYear');
    if (speciesId !== null) items = items.filter((o) => o.speciesId === speciesId);
    if (fromYear !== null) items = items.filter((o) => o.year !== null && o.year >= fromYear);
    if (toYear !== null) items = items.filter((o) => o.year !== null && o.year <= toYear);

    if (params['group']) {
      const group = GROUPS.find((g) => g.toLowerCase() === params['group'].toLowerCase());
      if (group) items = items.filter((o) => o.group === group);
      else errors['group'] = [`Grupos aceitos: ${GROUPS.join(', ')}.`];
    }
    if (params['source']) {
      const source = params['source'].toLowerCase();
      if (source === 'obis' || source === 'expedition') items = items.filter((o) => o.source === source);
      else errors['source'] = ['Use obis ou expedition.'];
    }
    if (params['bbox']) {
      const box = params['bbox'].split(',').map(Number);
      const [minLon, minLat, maxLon, maxLat] = box;
      const valid =
        box.length === 4 && box.every(Number.isFinite) && minLon < maxLon && minLat < maxLat &&
        minLon >= -180 && maxLon <= 180 && minLat >= -90 && maxLat <= 90;
      if (valid) {
        items = items.filter((o) => o.longitude >= minLon && o.longitude <= maxLon && o.latitude >= minLat && o.latitude <= maxLat);
      } else {
        errors['bbox'] = ['Use o formato minLon,minLat,maxLon,maxLat com valores em graus.'];
      }
    }
    if (Object.keys(errors).length) throw invalid(errors);
    return items;
  }

  private occurrenceList(params: Record<string, string>): Occurrence[] {
    const limit = Math.min(Math.max(Number(params['limit'] ?? 2000) || 2000, 1), MAX_LIMIT);
    return this.filter(params)
      .sort((a, b) => (b.year ?? -Infinity) - (a.year ?? -Infinity) || (b.eventDate ?? '').localeCompare(a.eventDate ?? ''))
      .slice(0, limit);
  }

  private speciesList(params: Record<string, string>): SpeciesSummary[] {
    const occurrences = this.allOccurrences();
    let items = this.snapshot.species;
    if (params['group']) {
      const group = GROUPS.find((g) => g.toLowerCase() === params['group'].toLowerCase());
      if (!group) throw invalid({ group: [`Grupos aceitos: ${GROUPS.join(', ')}.`] });
      items = items.filter((s) => s.group === group);
    }
    if (params['threatenedOnly'] === 'true') items = items.filter((s) => s.isThreatened);
    if (params['q']?.trim()) {
      const term = params['q'].trim().toLowerCase();
      items = items.filter((s) =>
        [s.commonName, s.scientificName, s.commonNameEn].some((name) => name.toLowerCase().includes(term)),
      );
    }
    return items
      .map((s) => {
        const own = occurrences.filter((o) => o.speciesId === s.id);
        const years = own.flatMap((o) => (o.year !== null ? [o.year] : []));
        return { ...s, occurrenceCount: own.length, lastRecordYear: years.length ? Math.max(...years) : null };
      })
      .sort((a, b) => a.commonName.localeCompare(b.commonName, 'pt-BR'));
  }

  private speciesDetail(id: number): SpeciesDetail {
    const base = this.snapshot.speciesDetails[id];
    if (!base) throw notFound();
    const own = this.allOccurrences().filter((o) => o.speciesId === id);
    const years = own.flatMap((o) => (o.year !== null ? [o.year] : []));
    const depths = own.flatMap((o) => (o.depthMeters !== null ? [o.depthMeters] : []));
    const datasets = new Map<string, number>();
    for (const o of own) if (o.datasetName) datasets.set(o.datasetName, (datasets.get(o.datasetName) ?? 0) + 1);
    return {
      ...base,
      occurrenceCount: own.length,
      firstRecordYear: years.length ? Math.min(...years) : null,
      lastRecordYear: years.length ? Math.max(...years) : null,
      minDepthMeters: depths.length ? Math.min(...depths) : null,
      maxDepthMeters: depths.length ? Math.max(...depths) : null,
      topDatasets: [...datasets]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, records]) => ({ name, records })),
    };
  }

  // ---- Indicadores ------------------------------------------------------------------------------

  private summary(): Summary {
    const occurrences = this.allOccurrences();
    const species = this.speciesList({});
    const years = occurrences.flatMap((o) => (o.year !== null ? [o.year] : []));
    const byGroup = GROUPS.flatMap((group) => {
      const members = species.filter((s) => s.group === group);
      return members.length ? [{ group, species: members.length, records: members.reduce((n, s) => n + s.occurrenceCount, 0) }] : [];
    }).sort((a, b) => b.records - a.records);
    return {
      ...this.snapshot.summary,
      speciesTracked: species.length,
      threatenedSpecies: species.filter((s) => s.isThreatened).length,
      occurrences: occurrences.length,
      firstRecordYear: years.length ? Math.min(...years) : null,
      lastRecordYear: years.length ? Math.max(...years) : null,
      byGroup,
    };
  }

  /** Mesma grade do HotspotCalculator.cs. */
  private hotspots(params: Record<string, string>): Hotspot[] {
    const size = params['cellSize'] !== undefined ? Number(params['cellSize']) : 1;
    if (!(size >= 0.1 && size <= 10)) throw invalid({ cellSize: ['Use um valor entre 0.1 e 10 graus.'] });
    const top = Math.min(Math.max(Number(params['top'] ?? 25) || 25, 1), 200);

    const cells = new Map<string, { x: number; y: number; records: number; species: Set<number> }>();
    for (const o of this.filter(params)) {
      const x = Math.floor(o.longitude / size);
      const y = Math.floor(o.latitude / size);
      const key = `${x}:${y}`;
      const cell = cells.get(key) ?? { x, y, records: 0, species: new Set<number>() };
      cell.records++;
      cell.species.add(o.speciesId);
      cells.set(key, cell);
    }
    const ranked = [...cells.values()]
      .sort((a, b) => b.records - a.records || b.species.size - a.species.size)
      .slice(0, top);
    if (!ranked.length) return [];
    const max = ranked[0].records;
    const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
    return ranked.map((c) => {
      const minLon = r6(c.x * size);
      const minLat = r6(c.y * size);
      const maxLon = r6(minLon + size);
      const maxLat = r6(minLat + size);
      return {
        minLon, minLat, maxLon, maxLat,
        centerLon: (minLon + maxLon) / 2,
        centerLat: (minLat + maxLat) / 2,
        records: c.records,
        distinctSpecies: c.species.size,
        intensity: Math.round((c.records / max) * 1000) / 1000,
      };
    });
  }

  private trends(params: Record<string, string>): YearCount[] {
    const counts = new Map<number, number>();
    for (const o of this.filter(params)) if (o.year !== null) counts.set(o.year, (counts.get(o.year) ?? 0) + 1);
    return [...counts].sort((a, b) => a[0] - b[0]).map(([year, records]) => ({ year, records }));
  }

  private oceanography(parts: string[], params: Record<string, string>): unknown {
    if (parts[1] !== 'stations') throw notFound();
    if (parts.length === 2) return this.snapshot.stations;
    const id = parts[2];
    if (!this.snapshot.stations.some((s) => s.id === id)) throw notFound();
    if (parts[3] === 'sst') {
      const series = this.snapshot.sst[id];
      const days = Number(params['days'] ?? 30) || 30;
      return { ...series, readings: series.readings.slice(-days) };
    }
    if (parts[3] === 'telemetry') {
      const metric = (params['metric'] ?? 'salinity') as SimulatedMetric;
      const series = this.snapshot.telemetry[id]?.[metric];
      if (!series) throw invalid({ metric: ['Use salinity, dissolvedOxygen ou turbidity.'] });
      return series;
    }
    throw notFound();
  }

  // ---- Expedições -------------------------------------------------------------------------------

  private summaryOf(e: StoredExpedition): ExpeditionSummary {
    const own = this.state.observations.filter((o) => o.expeditionId === e.id);
    return {
      ...e,
      observations: own.length,
      individuals: own.reduce((n, o) => n + o.individuals, 0),
      speciesObserved: new Set(own.map((o) => o.speciesId)).size,
    };
  }

  private find(id: number): StoredExpedition {
    const expedition = this.state.expeditions.find((e) => e.id === id);
    if (!expedition) throw notFound();
    return expedition;
  }

  private expeditionList(): ExpeditionSummary[] {
    return this.state.expeditions
      .map((e) => this.summaryOf(e))
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.startDate.localeCompare(a.startDate));
  }

  private expeditionDetail(id: number): ExpeditionDetail {
    const expedition = this.find(id);
    const species = new Map(this.snapshot.species.map((s) => [s.id, s]));
    const observations = this.state.observations
      .filter((o) => o.expeditionId === id)
      .sort((a, b) => b.observedAt.localeCompare(a.observedAt))
      .map(({ expeditionId: _, ...o }) => {
        const s = species.get(o.speciesId)!;
        return { ...o, commonName: s.commonName, scientificName: s.scientificName, group: s.group, status: s.status };
      });
    return { expedition: this.summaryOf(expedition), observations };
  }

  private createExpedition(body: NewExpedition): { id: number } {
    const errors: Record<string, string[]> = {};
    const text = (key: keyof NewExpedition, min: number, max: number, label: string) => {
      const value = String(body[key] ?? '').trim();
      if (value.length < min || value.length > max) errors[key] = [`${label} precisa ter entre ${min} e ${max} caracteres.`];
    };
    text('name', 3, 200, 'O nome');
    text('vessel', 2, 120, 'A embarcação');
    text('region', 2, 200, 'A região');
    text('objective', 5, 1000, 'O objetivo');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.startDate ?? '')) errors['startDate'] = ['Informe a data de início.'];
    if (body.endDate && body.endDate < body.startDate) errors['endDate'] = ['A data de fim não pode ser antes do início.'];
    if (Object.keys(errors).length) throw invalid(errors);

    const today = dateOnly(this.now().toISOString());
    const id = Math.max(0, ...this.state.expeditions.map((e) => e.id)) + 1;
    this.state.expeditions.push({
      id,
      name: body.name.trim(),
      vessel: body.vessel.trim(),
      region: body.region.trim(),
      objective: body.objective.trim(),
      startDate: body.startDate,
      endDate: body.endDate || null,
      equipment: [...new Set((body.equipment ?? []).map((x) => x.trim()).filter(Boolean))].slice(0, 20),
      isDemo: false,
      status: body.startDate > today ? 'planned' : 'active',
    });
    this.save();
    return { id };
  }

  private updateStatus(id: number, status: ExpeditionStatus): void {
    const expedition = this.find(id);
    expedition.status = status;
    if (status === 'completed' && !expedition.endDate) expedition.endDate = dateOnly(this.now().toISOString());
    this.save();
  }

  /** Mesmas regras do backend: valida, aceita reenvio sem duplicar e respeita missão encerrada. */
  private addObservation(id: number, body: NewObservation): DemoResponse {
    const expedition = this.find(id);

    if (body.clientId) {
      const existing = this.state.observations.find((o) => o.clientId === body.clientId);
      if (existing) {
        if (existing.expeditionId !== id) throw new DemoError(409, { title: 'Este registro de campo já foi enviado para outra missão.' });
        return { status: 200, body: { id: existing.id } };
      }
    }

    const errors: Record<string, string[]> = {};
    const observedDay = dateOnly(body.observedAt ?? '');
    const recordedBeforeClosing =
      !!body.clientId && !!expedition.endDate && observedDay <= expedition.endDate && observedDay >= expedition.startDate;
    if (expedition.status === 'completed' && !recordedBeforeClosing) errors['status'] = ['Missão encerrada não recebe novas observações.'];
    if ((body.equipment?.length ?? 0) > 120) errors['equipment'] = ['Equipamento com até 120 caracteres.'];
    if (!(body.latitude >= -90 && body.latitude <= 90 && body.longitude >= -180 && body.longitude <= 180)) {
      errors['location'] = ['Latitude entre -90 e 90, longitude entre -180 e 180.'];
    }
    if (!(body.individuals >= 1 && body.individuals <= 10_000)) errors['individuals'] = ['Informe entre 1 e 10.000 indivíduos.'];
    if (!body.observer?.trim() || body.observer.length > 60) errors['observer'] = ['Informe quem observou (até 60 caracteres).'];
    if (!(new Date(body.observedAt).getTime() <= this.now().getTime() + 5 * 60_000)) errors['observedAt'] = ['A observação não pode estar no futuro.'];
    if (body.waterTemperatureC !== null && !(body.waterTemperatureC >= -3 && body.waterTemperatureC <= 40)) {
      errors['waterTemperatureC'] = ['Temperatura da água fora do intervalo físico (-3 a 40 °C).'];
    }
    if (!this.snapshot.species.some((s) => s.id === body.speciesId)) errors['speciesId'] = ['Espécie não encontrada no catálogo.'];
    if (Object.keys(errors).length) throw invalid(errors);

    const observationId = Math.max(0, ...this.state.observations.map((o) => o.id)) + 1;
    this.state.observations.push({
      id: observationId,
      expeditionId: id,
      speciesId: body.speciesId,
      observedAt: new Date(body.observedAt).toISOString(),
      latitude: body.latitude,
      longitude: body.longitude,
      individuals: body.individuals,
      behavior: body.behavior?.trim() || null,
      notes: body.notes?.trim() || null,
      observer: body.observer.trim(),
      waterTemperatureC: body.waterTemperatureC,
      equipment: body.equipment?.trim() || null,
      clientId: body.clientId || null,
    });
    this.save();
    return { status: 201, body: { id: observationId } };
  }

  // ---- Estado local -----------------------------------------------------------------------------

  private load(): DemoState {
    try {
      const saved = JSON.parse(this.storage.getItem(STATE_KEY) ?? 'null') as DemoState | null;
      if (saved?.version === 1) return saved;
    } catch {
      // Estado corrompido: recomeça do retrato.
    }
    return {
      version: 1,
      expeditions: this.snapshot.expeditions.map(({ expedition: { observations: _, individuals: __, speciesObserved: ___, ...e } }) => e),
      observations: this.snapshot.expeditions.flatMap((d) =>
        d.observations.map(({ commonName: _, scientificName: __, group: ___, status: ____, ...o }) => ({ ...o, expeditionId: d.expedition.id })),
      ),
    };
  }

  private save(): void {
    try {
      this.storage.setItem(STATE_KEY, JSON.stringify(this.state));
    } catch {
      // Sem espaço ou modo privado: a demonstração segue só na memória desta aba.
    }
  }
}
