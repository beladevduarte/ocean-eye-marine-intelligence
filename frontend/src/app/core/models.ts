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
