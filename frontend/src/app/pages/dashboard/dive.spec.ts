import { describe, expect, it } from 'vitest';
import { PHOTOS } from '../../core/photos';
import { darkness, railPosition } from '../../core/depth';
import { depthAt } from './dashboard';

describe('depthAt', () => {
  const anchors = [
    { at: 600, depth: 10 },
    { at: 1400, depth: 40 },
    { at: 2400, depth: 1000 },
  ];

  it('starts at the surface', () => {
    expect(depthAt(0, anchors)).toBe(0);
  });

  it('interpolates between layers', () => {
    expect(depthAt(300, anchors)).toBeCloseTo(5);
    expect(depthAt(1000, anchors)).toBeCloseTo(25);
  });

  it('stays at the last layer after it', () => {
    expect(depthAt(9000, anchors)).toBe(1000);
  });
});

describe('light and depth', () => {
  it('keeps the first tens of meters lit and goes dark below the twilight zone', () => {
    expect(darkness(20)).toBeLessThan(0.4);
    expect(darkness(500)).toBeGreaterThan(0.8);
    expect(railPosition(1000)).toBeCloseTo(1, 2);
  });
});

describe('species photos', () => {
  it('only uses Creative Commons photos with author and source page', () => {
    for (const [name, p] of Object.entries(PHOTOS)) {
      expect(p.license, name).toMatch(/^CC/);
      expect(p.author.length, name).toBeGreaterThan(1);
      expect(p.page, name).toMatch(/^https:\/\/www\.inaturalist\.org\/photos\/\d+$/);
      expect(p.url, name).toMatch(/^https:\/\/inaturalist-open-data\.s3\.amazonaws\.com\//);
    }
  });
});
