/** Leitura de WAV, espectrograma e sinais sintéticos, tudo no navegador. */

export interface MonoAudio {
  rate: number;
  channels: number;
  samples: Float32Array;
}

export function parseWav(buffer: ArrayBuffer): MonoAudio {
  const view = new DataView(buffer);
  const tag = (offset: number) =>
    String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

  if (buffer.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('O arquivo não é um WAV válido.');

  let offset = 12;
  let format = 0;
  let channels = 0;
  let rate = 0;
  let bits = 0;
  let data: { start: number; length: number } | null = null;

  while (offset + 8 <= buffer.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      rate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
      if (format === 0xfffe) format = view.getUint16(body + 24, true); // WAVE_FORMAT_EXTENSIBLE
    } else if (id === 'data') {
      data = { start: body, length: Math.min(size, buffer.byteLength - body) };
    }
    offset = body + size + (size % 2);
  }

  if (!data || !channels || !rate) throw new Error('O WAV não tem cabeçalho ou dados de áudio.');
  if (!((format === 1 && [8, 16, 24, 32].includes(bits)) || (format === 3 && bits === 32))) {
    throw new Error('Formato de WAV não suportado (use PCM 8/16/24/32 bits ou float 32).');
  }

  const bytes = bits / 8;
  const frames = Math.floor(data.length / (bytes * channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      const p = data.start + (i * channels + c) * bytes;
      if (format === 3) sum += view.getFloat32(p, true);
      else if (bits === 8) sum += (view.getUint8(p) - 128) / 128;
      else if (bits === 16) sum += view.getInt16(p, true) / 32768;
      else if (bits === 24) {
        const v = view.getUint8(p) | (view.getUint8(p + 1) << 8) | (view.getInt8(p + 2) << 16);
        sum += v / 8388608;
      } else sum += view.getInt32(p, true) / 2147483648;
    }
    samples[i] = sum / channels;
  }
  return { rate, channels, samples };
}

export function encodeWav(samples: Float32Array, rate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => [...text].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  }
  return buffer;
}

/** FFT radix-2 in-place. `re` e `im` precisam ter tamanho potência de 2. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

export interface Spectrogram {
  /** dB por quadro: frames[t][bin]. */
  frames: Float32Array[];
  binHz: number;
  frameSeconds: number;
  min: number;
  max: number;
}

/**
 * Janela longa o bastante para separar frequências graves (resolução de ~2 Hz em gravações
 * de infrassom, ~8 Hz no áudio comum), com passos curtos entre quadros para manter a precisão no tempo.
 */
export function spectrogram(audio: MonoAudio, maxFrames = 1600): Spectrogram {
  const size = 2 ** Math.ceil(Math.log2(Math.min(audio.rate / 2, 2000)));
  const hop = Math.max(size / 8, Math.ceil((audio.samples.length - size) / maxFrames));
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
  const frames: Float32Array[] = [];
  let min = Infinity;
  let max = -Infinity;
  const re = new Float32Array(size);
  const im = new Float32Array(size);

  for (let start = 0; start + size <= audio.samples.length; start += hop) {
    for (let i = 0; i < size; i++) {
      re[i] = audio.samples[start + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    const db = new Float32Array(size / 2);
    for (let k = 0; k < size / 2; k++) {
      db[k] = 10 * Math.log10((re[k] * re[k] + im[k] * im[k]) / size + 1e-12);
      if (db[k] > max) max = db[k];
      if (db[k] < min) min = db[k];
    }
    frames.push(db);
  }

  return { frames, binHz: audio.rate / size, frameSeconds: hop / audio.rate, min, max };
}

/** Escala logarítmica de frequência: 0 = topo (nyquist), 1 = base (minHz). */
export function freqToY(hz: number, minHz: number, maxHz: number): number {
  const clamped = Math.min(Math.max(hz, minHz), maxHz);
  return 1 - Math.log(clamped / minHz) / Math.log(maxHz / minHz);
}

export function yToFreq(y: number, minHz: number, maxHz: number): number {
  return minHz * Math.pow(maxHz / minHz, 1 - y);
}

// ---------- Sinais sintéticos (mesma ideia do ocean_acoustics/synth.py) ----------

function noise(seconds: number, rate: number, level: number, seed: number): Float32Array {
  let s = seed;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  const out = new Float32Array(Math.round(seconds * rate));
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < out.length; i++) {
    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    out[i] = (b0 + b1 + b2 + w * 0.1848) * level * 0.25;
  }
  return out;
}

function addTone(out: Float32Array, rate: number, start: number, seconds: number, freqAt: (t: number) => number, gain: number, fade = 0.05, harmonic = 0): void {
  const n = Math.round(seconds * rate);
  const fadeN = Math.round(fade * rate);
  let phase = 0;
  for (let i = 0; i < n && start * rate + i < out.length; i++) {
    const t = i / n;
    phase += (2 * Math.PI * freqAt(t)) / rate;
    const env = Math.min(1, i / fadeN, (n - i) / fadeN);
    out[Math.round(start * rate) + i] += (Math.sin(phase) + harmonic * Math.sin(2 * phase)) * env * gain;
  }
}

export type SyntheticKind = 'humpback' | 'dolphin' | 'fin';

export function synthesize(kind: SyntheticKind): MonoAudio {
  if (kind === 'humpback') {
    const rate = 16000;
    const out = noise(6, rate, 0.02, 7);
    for (const [start, base] of [[0.6, 300], [2.4, 520], [4.2, 380]]) {
      addTone(out, rate, start, 1.2, (t) => base + 120 * Math.sin(2 * Math.PI * 0.72 * t), 0.5, 0.05, 0.4);
    }
    return { rate, channels: 1, samples: out };
  }
  if (kind === 'dolphin') {
    const rate = 48000;
    const out = noise(4, rate, 0.02, 11);
    for (const start of [0.5, 1.6, 2.7]) addTone(out, rate, start, 0.5, (t) => 7000 + 7000 * t ** 1.5, 0.35, 0.02);
    return { rate, channels: 1, samples: out };
  }
  const rate = 2000;
  const out = noise(12, rate, 0.01, 3);
  for (const start of [1, 5, 9]) addTone(out, rate, start, 1, (t) => 30 - 10 * t, 0.6, 0.1);
  return { rate, channels: 1, samples: out };
}
