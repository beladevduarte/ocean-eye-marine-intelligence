import { describe, expect, it } from 'vitest';
import { SpeciesSummary } from '../../core/models';
import { PHOTOS } from '../../core/photos';
import { sortSpecies } from './species-list';
import { buildRound, shuffle } from './species-quiz';

const names = Object.keys(PHOTOS);

function species(id: number, extra: Partial<SpeciesSummary> = {}): SpeciesSummary {
  return {
    id,
    scientificName: names[id % names.length],
    commonName: `Espécie ${id}`,
    commonNameEn: '',
    aphiaId: id,
    group: 'whale',
    status: 'leastConcern',
    statusAssessmentYear: 2020,
    isThreatened: false,
    occurrenceCount: id * 10,
    lastRecordYear: 2024,
    ...extra,
  } as SpeciesSummary;
}

/** Sequência fixa, para o teste não depender da sorte. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

describe('sortSpecies', () => {
  const list = [
    species(1, { commonName: 'Peixe-boi', status: 'endangered' }),
    species(3, { commonName: 'Baleia-jubarte' }),
    species(2, { commonName: 'Tartaruga-de-pente', status: 'criticallyEndangered' }),
  ];

  it('puts the species with more records first by default', () => {
    expect(sortSpecies(list, 'records').map((s) => s.id)).toEqual([3, 2, 1]);
  });

  it('sorts by common name in Portuguese order', () => {
    expect(sortSpecies(list, 'name').map((s) => s.commonName)).toEqual(['Baleia-jubarte', 'Peixe-boi', 'Tartaruga-de-pente']);
  });

  it('puts the most threatened first', () => {
    expect(sortSpecies(list, 'threat').map((s) => s.id)).toEqual([2, 1, 3]);
  });

  it('does not change the original list', () => {
    sortSpecies(list, 'name');
    expect(list.map((s) => s.id)).toEqual([1, 3, 2]);
  });
});

describe('species quiz', () => {
  const pool = Array.from({ length: 8 }, (_, i) => species(i + 1));

  it('builds a round with four different options including the answer', () => {
    const round = buildRound(pool, undefined, seeded(7))!;
    const ids = round.options.map((o) => o.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).toContain(round.answer.id);
  });

  it('does not repeat the previous answer', () => {
    const random = seeded(3);
    let previous: number | undefined;
    for (let i = 0; i < 30; i++) {
      const round = buildRound(pool, previous, random)!;
      expect(round.answer.id).not.toBe(previous);
      previous = round.answer.id;
    }
  });

  it('needs at least four species with photo', () => {
    expect(buildRound(pool.slice(0, 3))).toBeNull();
  });

  it('shuffles without losing items', () => {
    expect(shuffle([1, 2, 3, 4, 5], seeded(11)).sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
