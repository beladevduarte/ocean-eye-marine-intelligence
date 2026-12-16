import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AcousticAnalysis,
  ExpeditionDetail,
  ExpeditionStatus,
  ExpeditionSummary,
  NewExpedition,
  NewObservation,
  OceanAlert,
  SimulatedMetric,
  SstSeries,
  StationSnapshot,
  TelemetrySeries,
  Hotspot,
  IngestionReport,
  Occurrence,
  OccurrenceFilter,
  SpeciesDetail,
  SpeciesGroup,
  SpeciesSummary,
  Summary,
  YearCount,
} from './models';

/** Remove filtros vazios para a URL ficar limpa e o cache do navegador funcionar. */
export function toParams(values: object): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === '') continue;
    params = params.set(key, String(value));
  }
  return params;
}

@Injectable({ providedIn: 'root' })
export class OceanEyeApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1';

  species(filter: { group?: SpeciesGroup | null; q?: string; threatenedOnly?: boolean } = {}): Observable<SpeciesSummary[]> {
    return this.http.get<SpeciesSummary[]>(`${this.base}/species`, { params: toParams(filter) });
  }

  speciesDetail(id: number): Observable<SpeciesDetail> {
    return this.http.get<SpeciesDetail>(`${this.base}/species/${id}`);
  }

  occurrences(filter: OccurrenceFilter = {}): Observable<Occurrence[]> {
    return this.http.get<Occurrence[]>(`${this.base}/occurrences`, { params: toParams(filter) });
  }

  summary(): Observable<Summary> {
    return this.http.get<Summary>(`${this.base}/insights/summary`);
  }

  hotspots(filter: OccurrenceFilter & { cellSize?: number; top?: number } = {}): Observable<Hotspot[]> {
    return this.http.get<Hotspot[]>(`${this.base}/insights/hotspots`, { params: toParams(filter) });
  }

  trends(filter: OccurrenceFilter = {}): Observable<YearCount[]> {
    return this.http.get<YearCount[]>(`${this.base}/insights/trends`, { params: toParams(filter) });
  }

  ingestionRuns(): Observable<IngestionReport[]> {
    return this.http.get<IngestionReport[]>(`${this.base}/ingestion/runs`);
  }

  stations(): Observable<StationSnapshot[]> {
    return this.http.get<StationSnapshot[]>(`${this.base}/oceanography/stations`);
  }

  sst(stationId: string, days = 30): Observable<SstSeries> {
    return this.http.get<SstSeries>(`${this.base}/oceanography/stations/${stationId}/sst`, { params: toParams({ days }) });
  }

  telemetry(stationId: string, metric: SimulatedMetric, hours = 48): Observable<TelemetrySeries> {
    return this.http.get<TelemetrySeries>(`${this.base}/oceanography/stations/${stationId}/telemetry`, {
      params: toParams({ metric, hours }),
    });
  }

  expeditions(): Observable<ExpeditionSummary[]> {
    return this.http.get<ExpeditionSummary[]>(`${this.base}/expeditions`);
  }

  expedition(id: number): Observable<ExpeditionDetail> {
    return this.http.get<ExpeditionDetail>(`${this.base}/expeditions/${id}`);
  }

  createExpedition(body: NewExpedition): Observable<{ id: number }> {
    return this.http.post<{ id: number }>(`${this.base}/expeditions`, body);
  }

  updateExpeditionStatus(id: number, status: ExpeditionStatus): Observable<void> {
    return this.http.patch<void>(`${this.base}/expeditions/${id}/status`, { status });
  }

  addObservation(expeditionId: number, body: NewObservation): Observable<{ id: number }> {
    return this.http.post<{ id: number }>(`${this.base}/expeditions/${expeditionId}/observations`, body);
  }

  alerts(): Observable<OceanAlert[]> {
    return this.http.get<OceanAlert[]>(`${this.base}/alerts`);
  }

  analyzeAudio(file: Blob, name: string): Observable<AcousticAnalysis> {
    const form = new FormData();
    form.append('file', file, name);
    return this.http.post<AcousticAnalysis>(`${this.base}/acoustics/analyze`, form);
  }
}
