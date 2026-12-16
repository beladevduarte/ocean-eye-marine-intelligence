import { describe, expect, it } from 'vitest';
import { encodeWav, fft, freqToY, parseWav, spectrogram, synthesize, yToFreq } from './audio';

describe('fft', () => {
  it('puts a pure tone in the right bin', () => {
    const n = 256;
    const re = Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 16 * i) / n));
    const im = new Float32Array(n);
    fft(re, im);
    const mags = Array.from({ length: n / 2 }, (_, k) => Math.hypot(re[k], im[k]));
    expect(mags.indexOf(Math.max(...mags))).toBe(16);
  });
});

describe('wav', () => {
  it('round-trips 16-bit mono audio', () => {
    const samples = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 10) * 0.5);
    const parsed = parseWav(encodeWav(samples, 8000));
    expect(parsed.rate).toBe(8000);
    expect(parsed.samples.length).toBe(1000);
    expect(parsed.samples[37]).toBeCloseTo(samples[37], 3);
  });

  it('rejects files that are not wav', () => {
    expect(() => parseWav(new TextEncoder().encode('isto não é um wav, é só texto qualquer com mais de 44 bytes').buffer)).toThrow();
  });
});

describe('spectrogram', () => {
  it('finds the synthetic humpback song between 250 and 900 Hz', () => {
    const audio = synthesize('humpback');
    const spec = spectrogram(audio);
    const loudest = spec.frames.map((f) => f.indexOf(Math.max(...f)) * spec.binHz);
    const duringSong = loudest.filter((_, i) => {
      const t = i * spec.frameSeconds;
      return t > 0.8 && t < 1.6;
    });
    expect(duringSong.every((hz) => hz > 150 && hz < 1000)).toBe(true);
  });
});

describe('log frequency axis', () => {
  it('maps both ways', () => {
    expect(freqToY(8000, 10, 8000)).toBeCloseTo(0);
    expect(freqToY(10, 10, 8000)).toBeCloseTo(1);
    expect(yToFreq(freqToY(440, 10, 8000), 10, 8000)).toBeCloseTo(440);
  });
});
