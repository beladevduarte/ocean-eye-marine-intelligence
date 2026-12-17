// Gera o retrato de dados da demonstração online a partir de uma API rodando.
// Os registros do OBIS e as temperaturas da NOAA são reais; a telemetria segue simulada e marcada assim.
//
// Uso (com a API no ar, depois da ingestão do OBIS terminar):
//   node scripts/demo-snapshot.mjs http://localhost:5100
// Grava src/demo-data/snapshot.json.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = (process.argv[2] ?? 'http://localhost:5100').replace(/\/$/, '') + '/api/v1';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'demo-data', 'snapshot.json');

async function get(path) {
  const response = await fetch(base + path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

const species = await get('/species');
const runs = await get('/ingestion/runs');
if (runs.length < species.length || runs.some((r) => r.error)) {
  throw new Error('A ingestão do OBIS ainda não terminou ou teve erro. Espere e rode de novo.');
}

const speciesDetails = {};
const occurrences = [];
for (const s of species) {
  speciesDetails[s.id] = await get(`/species/${s.id}`);
  // Só os registros do OBIS: os de expedição a demonstração recalcula a partir do diário.
  occurrences.push(...(await get(`/occurrences?speciesId=${s.id}&source=obis&limit=5000`)));
}

const stations = await get('/oceanography/stations');
const sst = {};
const telemetry = {};
for (const station of stations) {
  sst[station.id] = await get(`/oceanography/stations/${station.id}/sst?days=30`);
  telemetry[station.id] = {};
  for (const metric of ['salinity', 'dissolvedOxygen', 'turbidity']) {
    telemetry[station.id][metric] = await get(`/oceanography/stations/${station.id}/telemetry?metric=${metric}&hours=48`);
  }
}

const expeditions = [];
for (const e of await get('/expeditions')) expeditions.push(await get(`/expeditions/${e.id}`));

const snapshot = {
  takenAt: new Date().toISOString(),
  summary: await get('/insights/summary'),
  species,
  speciesDetails,
  occurrences,
  stations,
  sst,
  telemetry,
  alerts: await get('/alerts'),
  ingestionRuns: runs,
  expeditions,
};

await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(snapshot));
console.log(`${occurrences.length} registros do OBIS, ${stations.length} estações, ${expeditions.length} missões -> ${out}`);
