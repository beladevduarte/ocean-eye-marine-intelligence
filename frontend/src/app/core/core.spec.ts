import { describe, expect, it } from 'vitest';
import { toParams } from './api.service';
import { darkness, zoneName } from './depth';
import { formatCoordinate, formatDepth, formatRecordDate, yearsAgo } from './format';
import { FAMILIES, GROUPS, familyOf } from './taxonomy';
import { niceMax } from '../shared/trend-chart';

describe('formatação', () => {
  it('mostra só o ano quando o dia do registro é desconhecido', () => {
    expect(formatRecordDate(null, 1998)).toBe('1998 (dia não informado)');
    expect(formatRecordDate(null, null)).toBe('Data não informada');
    expect(formatRecordDate('2019-08-14', 2019)).toContain('2019');
  });

  it('escreve coordenadas com hemisfério', () => {
    expect(formatCoordinate(-22.9, -43.2)).toBe('22.900° S, 43.200° W');
  });

  it('deixa claro quando a profundidade não foi informada', () => {
    expect(formatDepth(null)).toBe('Profundidade não informada');
    expect(formatDepth(1200.4)).toBe('1.200 m');
  });

  it('conta há quantos anos foi o registro', () => {
    const now = new Date('2026-12-16T00:00:00Z');
    expect(yearsAgo(2026, now)).toBe('este ano');
    expect(yearsAgo(2025, now)).toBe('há 1 ano');
    expect(yearsAgo(2016, now)).toBe('há 10 anos');
  });
});

describe('taxonomia', () => {
  it('coloca todo grupo numa família com cor e formato próprios', () => {
    for (const group of Object.keys(GROUPS) as (keyof typeof GROUPS)[]) {
      expect(FAMILIES).toContain(familyOf(group));
    }
    expect(new Set(FAMILIES.map((f) => f.shape)).size).toBe(FAMILIES.length);
    expect(new Set(FAMILIES.map((f) => f.color)).size).toBe(FAMILIES.length);
  });
});

describe('profundidade', () => {
  it('escurece de forma logarítmica e satura em 1.000 m', () => {
    expect(darkness(0)).toBe(0);
    expect(darkness(999)).toBeCloseTo(1, 2);
    expect(darkness(5000)).toBe(1);
    expect(darkness(100)).toBeGreaterThan(darkness(10));
  });

  it('nomeia a zona pelagial', () => {
    expect(zoneName(0)).toBe('Superfície');
    expect(zoneName(120)).toBe('Zona epipelágica');
    expect(zoneName(400)).toBe('Zona mesopelágica');
    expect(zoneName(1000)).toBe('Zona batipelágica');
  });
});

describe('API', () => {
  it('não envia filtros vazios', () => {
    const params = toParams({ speciesId: 3, group: null, bbox: '', fromYear: undefined, limit: 10 });
    expect(params.toString()).toBe('speciesId=3&limit=10');
  });
});

describe('gráfico', () => {
  it('arredonda o topo do eixo para 1, 2 ou 5 × 10ⁿ', () => {
    expect(niceMax(7)).toBe(10);
    expect(niceMax(130)).toBe(200);
    expect(niceMax(420)).toBe(500);
    expect(niceMax(1000)).toBe(1000);
  });
});
