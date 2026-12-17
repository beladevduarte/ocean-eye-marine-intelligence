import { describe, expect, it } from 'vitest';
import { synthesize } from '../core/audio';
import { ExpeditionDetail, ExpeditionSummary, Hotspot, NewObservation, Occurrence, SpeciesDetail, SpeciesSummary, Summary, YearCount } from '../core/models';
import { detectBands } from './acoustic-bands';
import { DemoBackend, DemoError, DemoSnapshot, DemoStorage, STATE_KEY } from './demo-backend';

const species: SpeciesSummary[] = [
  { id: 1, scientificName: 'Megaptera novaeangliae', commonName: 'Baleia-jubarte', commonNameEn: 'Humpback whale', aphiaId: 137092, group: 'whale', status: 'leastConcern', statusAssessmentYear: 2018, isThreatened: false, occurrenceCount: 0, lastRecordYear: null },
  { id: 2, scientificName: 'Chelonia mydas', commonName: 'Tartaruga-verde', commonNameEn: 'Green turtle', aphiaId: 137206, group: 'seaTurtle', status: 'endangered', statusAssessmentYear: 2004, isThreatened: true, occurrenceCount: 0, lastRecordYear: null },
];

function occurrence(id: string, speciesId: number, lon: number, lat: number, year: number, datasetName = 'Projeto A'): Occurrence {
  const s = species.find((x) => x.id === speciesId)!;
  return {
    id, speciesId, scientificName: s.scientificName, commonName: s.commonName, group: s.group, status: s.status,
    latitude: lat, longitude: lon, eventDate: `${year}-06-01`, year, depthMeters: null, individualCount: 1,
    source: 'obis', basisOfRecord: 'HumanObservation', datasetName, institution: null,
  };
}

const expedition: ExpeditionDetail = {
  expedition: {
    id: 1, name: 'Cruzeiro de teste', vessel: 'Lancha Teste', region: 'RJ', objective: 'Testar a demonstração',
    status: 'active', startDate: '2026-12-01', endDate: null, equipment: ['CTD'], isDemo: true,
    observations: 1, individuals: 2, speciesObserved: 1,
  },
  observations: [{
    id: 1, speciesId: 1, commonName: 'Baleia-jubarte', scientificName: 'Megaptera novaeangliae', group: 'whale', status: 'leastConcern',
    observedAt: '2026-12-10T12:00:00.000Z', latitude: -23, longitude: -42, individuals: 2, behavior: null, notes: null,
    observer: 'AB', waterTemperatureC: 21, equipment: null, clientId: null,
  }],
};

function snapshot(): DemoSnapshot {
  return {
    takenAt: '2026-12-17T00:00:00Z',
    summary: { speciesTracked: 2, threatenedSpecies: 1, occurrences: 0, datasets: 2, firstRecordYear: null, lastRecordYear: null, byGroup: [], lastIngestionAt: '2026-12-17T00:00:00Z' } as Summary,
    species,
    speciesDetails: Object.fromEntries(species.map((s) => [s.id, { ...s, description: '', habitat: null, maxLengthMeters: null, firstRecordYear: null, minDepthMeters: null, maxDepthMeters: null, topDatasets: [], wormsUrl: '', obisUrl: '' } as SpeciesDetail])),
    occurrences: [
      occurrence('a', 1, -42.3, -23.2, 2020),
      occurrence('b', 1, -42.7, -23.4, 2021),
      occurrence('c', 2, -38.5, -17.9, 2019, 'Projeto B'),
    ],
    stations: [],
    sst: {},
    telemetry: {},
    alerts: [],
    ingestionRuns: [],
    expeditions: [expedition],
  };
}

function memoryStorage(): DemoStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const now = () => new Date('2026-12-17T15:00:00Z');
const get = <T>(api: DemoBackend, path: string, params: Record<string, string> = {}) =>
  api.handle({ method: 'GET', path, params }).body as T;

function sighting(extra: Partial<NewObservation> = {}): NewObservation {
  return {
    speciesId: 2, observedAt: '2026-12-17T14:00:00.000Z', latitude: -22.9, longitude: -42.0, individuals: 3,
    behavior: 'Alimentação', notes: null, observer: 'CD', waterTemperatureC: null, equipment: 'Drone', clientId: 'id-1', ...extra,
  };
}

describe('DemoBackend', () => {
  it('filtra ocorrências como a API: espécie, área e anos', () => {
    const api = new DemoBackend(snapshot(), memoryStorage(), now);
    expect(get<Occurrence[]>(api, '/occurrences', { speciesId: '2' }).map((o) => o.id)).toEqual(['c']);
    expect(get<Occurrence[]>(api, '/occurrences', { bbox: '-43,-24,-42,-23', source: 'obis' }).map((o) => o.id)).toEqual(['b', 'a']);
    expect(get<Occurrence[]>(api, '/occurrences', { fromYear: '2021', source: 'obis' }).map((o) => o.id)).toEqual(['b']);
  });

  it('recusa filtros inválidos com o mesmo formato de erro', () => {
    const api = new DemoBackend(snapshot(), memoryStorage(), now);
    expect(() => get(api, '/occurrences', { bbox: 'mar' })).toThrow(DemoError);
    expect(() => get(api, '/insights/hotspots', { cellSize: '50' })).toThrow(DemoError);
  });

  it('agrupa o mapa de calor na mesma grade do backend', () => {
    const api = new DemoBackend(snapshot(), memoryStorage(), now);
    const cells = get<Hotspot[]>(api, '/insights/hotspots', { cellSize: '1', top: '5' });
    // O avistamento da missão (-42, -23) cai na célula vizinha: o limite da célula é fechado embaixo.
    expect(cells[0]).toMatchObject({ minLon: -43, minLat: -24, records: 2, distinctSpecies: 1, intensity: 1 });
    expect(cells[1]).toMatchObject({ minLon: -39, minLat: -18, records: 1, intensity: 0.5 });
    expect(cells).toHaveLength(3);
  });

  it('conta registros por ano', () => {
    const api = new DemoBackend(snapshot(), memoryStorage(), now);
    expect(get<YearCount[]>(api, '/insights/trends', { source: 'obis' })).toEqual([
      { year: 2019, records: 1 },
      { year: 2020, records: 1 },
      { year: 2021, records: 1 },
    ]);
  });

  it('avistamento novo entra no diário, no mapa, na ficha e nos números do painel', () => {
    const storage = memoryStorage();
    const api = new DemoBackend(snapshot(), storage, now);
    const before = get<Summary>(api, '/insights/summary').occurrences;

    expect(api.handle({ method: 'POST', path: '/expeditions/1/observations', params: {}, body: sighting() }).status).toBe(201);

    expect(get<ExpeditionDetail>(api, '/expeditions/1').observations[0]).toMatchObject({ commonName: 'Tartaruga-verde', equipment: 'Drone' });
    expect(get<Occurrence[]>(api, '/occurrences', { source: 'expedition', speciesId: '2' })[0].datasetName).toBe('Cruzeiro de teste (demonstração)');
    expect(get<SpeciesDetail>(api, '/species/2').occurrenceCount).toBe(2);
    expect(get<Summary>(api, '/insights/summary').occurrences).toBe(before + 1);
    expect(storage.data.has(STATE_KEY)).toBe(true);
  });

  it('reenvio do mesmo registro não duplica, e trocar de missão é recusado', () => {
    const api = new DemoBackend(snapshot(), memoryStorage(), now);
    api.handle({ method: 'POST', path: '/expeditions', params: {}, body: { name: 'Outra missão', vessel: 'Barco', region: 'SP', objective: 'Comparar', startDate: '2026-12-01', endDate: null, equipment: [] } });
    const first = api.handle({ method: 'POST', path: '/expeditions/1/observations', params: {}, body: sighting() });
    const again = api.handle({ method: 'POST', path: '/expeditions/1/observations', params: {}, body: sighting() });

    expect(again).toEqual({ status: 200, body: first.body });
    expect(get<ExpeditionSummary[]>(api, '/expeditions').find((e) => e.id === 1)!.observations).toBe(2);
    expect(() => api.handle({ method: 'POST', path: '/expeditions/2/observations', params: {}, body: sighting() })).toThrow(
      expect.objectContaining({ status: 409 }),
    );
  });

  it('missão criada e encerrada continua no navegador depois de recarregar', () => {
    const storage = memoryStorage();
    const api = new DemoBackend(snapshot(), storage, now);
    const { id } = api.handle({ method: 'POST', path: '/expeditions', params: {}, body: { name: 'Censo de botos', vessel: 'Veleiro', region: 'SC', objective: 'Contar grupos', startDate: '2026-12-15', endDate: null, equipment: [' Binóculo ', 'Binóculo'] } }).body as { id: number };
    api.handle({ method: 'PATCH', path: `/expeditions/${id}/status`, params: {}, body: { status: 'completed' } });

    const reopened = new DemoBackend(snapshot(), storage, now);
    const saved = get<ExpeditionSummary[]>(reopened, '/expeditions').find((e) => e.id === id)!;
    expect(saved).toMatchObject({ status: 'completed', endDate: '2026-12-17', equipment: ['Binóculo'], isDemo: false });
  });

  it('valida o avistamento com as regras da API', () => {
    const api = new DemoBackend(snapshot(), memoryStorage(), now);
    expect(() =>
      api.handle({ method: 'POST', path: '/expeditions/1/observations', params: {}, body: sighting({ individuals: 0, observer: ' ', observedAt: '2027-01-01T00:00:00Z' }) }),
    ).toThrow(expect.objectContaining({ status: 400, error: expect.objectContaining({ errors: expect.objectContaining({ individuals: expect.any(Array), observer: expect.any(Array), observedAt: expect.any(Array) }) }) }));
  });
});

describe('detectBands', () => {
  it('aponta energia na faixa do canto de jubarte num sinal sintético, sem afirmar a espécie', () => {
    const result = detectBands(synthesize('humpback'), 'jubarte.wav');
    expect(result.experimental).toBe(true);
    expect(result.detections.length).toBeGreaterThan(0);
    expect(result.detections.every((d) => d.band === 'humpback')).toBe(true);
  });

  it('no assobio sintético, só a faixa dos assobios dispara', () => {
    const result = detectBands(synthesize('dolphin'), 'golfinho.wav');
    expect(new Set(result.detections.map((d) => d.band))).toEqual(new Set(['dolphin-whistle']));
  });
});
