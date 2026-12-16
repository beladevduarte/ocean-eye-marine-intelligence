import { describe, expect, it } from 'vitest';
import { diveDirection } from '../app';
import { parseLogbook } from '../core/logbook';
import { SpeciesSummary } from '../core/models';
import { score, sonarHits } from './sonar-search';
import { STATIONS } from './stations';

function species(id: number, commonName: string, scientificName: string, occurrenceCount = 10): SpeciesSummary {
  return {
    id,
    scientificName,
    commonName,
    commonNameEn: '',
    aphiaId: id,
    group: 'whale',
    status: 'leastConcern',
    statusAssessmentYear: 2020,
    isThreatened: false,
    occurrenceCount,
    lastRecordYear: 2024,
  };
}

const catalog = [
  species(1, 'Baleia-jubarte', 'Megaptera novaeangliae', 500),
  species(2, 'Tubarão-baleia', 'Rhincodon typus', 40),
  species(3, 'Tartaruga-verde', 'Chelonia mydas', 900),
];

describe('score', () => {
  it('prefere o começo do nome, depois começo de palavra, depois trecho', () => {
    expect(score('baleia', 'Baleia-jubarte')).toBe(3);
    expect(score('typus', 'Rhincodon typus')).toBe(2);
    expect(score('lei', 'Baleia-jubarte')).toBe(1);
    expect(score('polvo', 'Baleia-jubarte')).toBe(0);
  });
});

describe('sonarHits', () => {
  it('sem busca mostra os módulos e as espécies com mais registros', () => {
    const hits = sonarHits('', catalog);
    expect(hits.slice(0, STATIONS.length).every((h) => h.kind === 'station')).toBe(true);
    expect(hits[STATIONS.length].label).toBe('Tartaruga-verde');
  });

  it('ignora acentos e maiúsculas', () => {
    expect(sonarHits('TUBARAO', catalog)[0].path).toBe('/especies/2');
    expect(sonarHits('acustica', catalog)[0].path).toBe('/acustica');
  });

  it('acha pelo nome científico e põe o nome que começa com o termo na frente', () => {
    const hits = sonarHits('baleia', catalog);
    expect(hits.map((h) => h.label)).toEqual(['Baleia-jubarte', 'Tubarão-baleia']);
    expect(sonarHits('chelonia', catalog)[0].label).toBe('Tartaruga-verde');
  });

  it('marca as espécies que estão no diário', () => {
    const hit = sonarHits('jubarte', catalog, new Set([1]))[0];
    expect(hit.seen).toBe(true);
  });

  it('respeita o limite de resultados', () => {
    expect(sonarHits('a', catalog, new Set(), 3)).toHaveLength(3);
  });
});

describe('parseLogbook', () => {
  it('lê a lista salva e descarta lixo e repetidos', () => {
    expect(parseLogbook('[1,2,2,"x",3.5,4]')).toEqual([1, 2, 4]);
    expect(parseLogbook('{"a":1}')).toEqual([]);
    expect(parseLogbook('não é json')).toEqual([]);
    expect(parseLogbook(null)).toEqual([]);
  });
});

describe('diveDirection', () => {
  it('desce quando a tela de destino é mais funda', () => {
    expect(diveDirection(0, 400)).toBe('down');
    expect(diveDirection(1000, 120)).toBe('up');
    expect(diveDirection(400, 400)).toBe('level');
  });
});
