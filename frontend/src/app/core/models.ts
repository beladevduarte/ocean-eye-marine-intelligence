export type SpeciesGroup =
  | 'whale'
  | 'dolphin'
  | 'shark'
  | 'ray'
  | 'seaTurtle'
  | 'sirenian'
  | 'fish'
  | 'seabird';

export type ConservationStatus =
  | 'dataDeficient'
  | 'leastConcern'
  | 'nearThreatened'
  | 'vulnerable'
  | 'endangered'
  | 'criticallyEndangered';

export type OccurrenceSource = 'obis' | 'expedition';

export interface SpeciesSummary {
  id: number;
  scientificName: string;
  commonName: string;
  commonNameEn: string;
  aphiaId: number;
  group: SpeciesGroup;
  status: ConservationStatus;
  statusAssessmentYear: number;
  isThreatened: boolean;
  occurrenceCount: number;
  lastRecordYear: number | null;
}

export interface DatasetShare {
  name: string;
  records: number;
}

export interface SpeciesDetail extends Omit<SpeciesSummary, 'lastRecordYear'> {
  description: string;
  habitat: string | null;
  maxLengthMeters: number | null;
  firstRecordYear: number | null;
  lastRecordYear: number | null;
  minDepthMeters: number | null;
  maxDepthMeters: number | null;
  topDatasets: DatasetShare[];
  wormsUrl: string;
  obisUrl: string;
}

export interface Occurrence {
  id: string;
  speciesId: number;
  scientificName: string;
  commonName: string;
  group: SpeciesGroup;
  status: ConservationStatus;
  latitude: number;
  longitude: number;
  eventDate: string | null;
  year: number | null;
  depthMeters: number | null;
  individualCount: number | null;
  source: OccurrenceSource;
  basisOfRecord: string | null;
  datasetName: string | null;
  institution: string | null;
}

export interface OccurrenceFilter {
  speciesId?: number | null;
  group?: SpeciesGroup | null;
  bbox?: string | null;
  fromYear?: number | null;
  toYear?: number | null;
  source?: OccurrenceSource | null;
  limit?: number | null;
}

export interface Hotspot {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
  centerLon: number;
  centerLat: number;
  records: number;
  distinctSpecies: number;
  intensity: number;
}

export interface YearCount {
  year: number;
  records: number;
}

export interface GroupCount {
  group: SpeciesGroup;
  species: number;
  records: number;
}

export interface Summary {
  speciesTracked: number;
  threatenedSpecies: number;
  occurrences: number;
  datasets: number;
  firstRecordYear: number | null;
  lastRecordYear: number | null;
  byGroup: GroupCount[];
  lastIngestionAt: string | null;
}

export interface IngestionReport {
  speciesId: number;
  scientificName: string;
  availableAtSource: number;
  received: number;
  inserted: number;
  alreadyStored: number;
  discarded: number;
  finishedAt: string;
  error: string | null;
}

export type DataOrigin = 'measured' | 'simulated' | 'field' | 'demo';
export type SimulatedMetric = 'salinity' | 'dissolvedOxygen' | 'turbidity';

export interface MeasuredValue {
  value: number;
  unit: string;
  origin: 'measured';
  source: string;
  date: string;
  stale: boolean;
}

export interface SimulatedValue {
  metric: SimulatedMetric;
  label: string;
  value: number;
  unit: string;
  origin: 'simulated';
}

export interface StationSnapshot {
  id: string;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
  description: string;
  seaSurfaceTemperature: MeasuredValue | null;
  telemetry: SimulatedValue[];
}

export interface SstSeries {
  stationId: string;
  source: string;
  origin: 'measured';
  gridLatitude: number;
  gridLongitude: number;
  stale: boolean;
  readings: { date: string; temperatureC: number }[];
}

export interface TelemetrySeries {
  stationId: string;
  metric: SimulatedMetric;
  label: string;
  unit: string;
  origin: 'simulated';
  points: { timestamp: string; value: number }[];
}

export type ExpeditionStatus = 'planned' | 'active' | 'completed';

export interface ExpeditionSummary {
  id: number;
  name: string;
  vessel: string;
  region: string;
  objective: string;
  status: ExpeditionStatus;
  startDate: string;
  endDate: string | null;
  equipment: string[];
  isDemo: boolean;
  observations: number;
  individuals: number;
  speciesObserved: number;
}

export interface ObservationRecord {
  id: number;
  speciesId: number;
  commonName: string;
  scientificName: string;
  group: SpeciesGroup;
  status: ConservationStatus;
  observedAt: string;
  latitude: number;
  longitude: number;
  individuals: number;
  behavior: string | null;
  notes: string | null;
  observer: string;
  waterTemperatureC: number | null;
  equipment: string | null;
  clientId: string | null;
}

export interface ExpeditionDetail {
  expedition: ExpeditionSummary;
  observations: ObservationRecord[];
}

export interface NewExpedition {
  name: string;
  vessel: string;
  region: string;
  objective: string;
  startDate: string;
  endDate: string | null;
  equipment: string[];
}

export interface NewObservation {
  speciesId: number;
  observedAt: string;
  latitude: number;
  longitude: number;
  individuals: number;
  behavior: string | null;
  notes: string | null;
  observer: string;
  waterTemperatureC: number | null;
  /** Equipamento usado no registro (binóculo, hidrofone, drone...). */
  equipment: string | null;
  /** Gerado no aparelho; permite reenviar sem duplicar. */
  clientId: string;
}

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface OceanAlert {
  id: string;
  severity: AlertSeverity;
  category: string;
  title: string;
  detail: string;
  stationId: string | null;
  expeditionId: number | null;
  origin: DataOrigin;
  at: string;
}

export interface AcousticDetection {
  band: string;
  label: string;
  start_s: number;
  end_s: number;
  peak_hz: number;
  snr_db: number;
  confidence: number;
}

export interface AcousticAnalysis {
  sample_rate: number;
  duration_s: number;
  channels: number;
  detections: AcousticDetection[];
  band_energy_db: Record<string, number>;
  notes: string[];
  fileName: string;
  experimental: boolean;
}
