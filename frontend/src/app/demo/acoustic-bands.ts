import { AcousticDetection, AcousticAnalysis } from '../core/models';
import { MonoAudio, fft } from '../core/audio';

/**
 * Mesma detecção do serviço em Python (data-science/acoustic-monitoring), portada para a demonstração
 * online, que não tem servidor. Mede a energia em faixas de frequência conhecidas e marca os trechos em
 * que ela fica bem acima do ruído de fundo da própria gravação. Não identifica espécie: só diz que há
 * energia na faixa típica de um grupo.
 */
interface Band {
  key: string;
  label: string;
  lowHz: number;
  highHz: number;
  minDurationS: number;
}

export const BANDS: readonly Band[] = [
  { key: 'fin-blue', label: 'Pulsos de baixa frequência (baleia-fin ou azul)', lowHz: 15, highHz: 45, minDurationS: 0.5 },
  { key: 'humpback', label: 'Canto de baleia-jubarte', lowHz: 100, highHz: 2000, minDurationS: 0.4 },
  { key: 'dolphin-whistle', label: 'Assobio de golfinho', lowHz: 5000, highHz: 20000, minDurationS: 0.15 },
];

const MAX_SECONDS = 120;

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

export function detectBands(audio: MonoAudio, fileName: string, thresholdDb = 10): AcousticAnalysis {
  const rate = audio.rate;
  if (rate < 1000) throw new Error('Taxa de amostragem baixa demais.');
  const samples = audio.samples.subarray(0, rate * MAX_SECONDS);
  if (samples.length < Math.floor(rate / 4)) throw new Error('A gravação precisa ter pelo menos 0,25 segundo.');

  // Janela de ~50 ms com 50% de sobreposição, como no serviço em Python.
  const size = 2 ** Math.ceil(Math.log2(rate * 0.05));
  const step = size / 2;
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const frames = Math.max(1, Math.floor((samples.length - size) / step) + 1);
  const bins = size / 2 + 1;
  const freqs = Array.from({ length: bins }, (_, k) => (k * rate) / size);
  const db: Float32Array[] = [];
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  for (let f = 0; f < frames; f++) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < size; i++) re[i] = (samples[f * step + i] ?? 0) * window[i];
    fft(re, im);
    const column = new Float32Array(bins);
    for (let k = 0; k < bins; k++) column[k] = 10 * Math.log10((re[k] * re[k] + im[k] * im[k]) / (size * size) + 1e-12);
    db.push(column);
  }
  const frameS = step / rate;
  const timeOf = (f: number) => (f * step + size / 2) / rate;

  const nyquist = rate / 2;
  const notes: string[] = [];
  const detections: AcousticDetection[] = [];
  const bandEnergy: Record<string, number> = {};

  for (const band of BANDS) {
    if (band.lowHz >= nyquist) {
      notes.push(`${band.label}: a taxa de ${rate} Hz não alcança ${band.lowHz.toFixed(0)} Hz.`);
      continue;
    }
    const rows = freqs.flatMap((hz, k) => (hz >= band.lowHz && hz <= Math.min(band.highHz, nyquist) ? [k] : []));
    if (!rows.length) continue;

    // Piso no percentil 20: num canto longo, o som ocupa mais da metade da gravação.
    const energy = db.map((column) => Math.max(...rows.map((k) => column[k])));
    const floor = percentile(energy, 20);
    const snr = energy.map((e) => e - floor);
    bandEnergy[band.key] = round(energy.reduce((a, b) => a + b, 0) / energy.length, 2);

    let start = -1;
    for (let f = 0; f <= snr.length; f++) {
      const loud = f < snr.length && snr[f] > thresholdDb;
      if (loud && start < 0) start = f;
      if (!loud && start >= 0) {
        const end = f;
        if ((end - start) * frameS >= band.minDurationS) {
          let peakSnr = -Infinity;
          let peakDb = -Infinity;
          let peakHz = 0;
          for (let t = start; t < end; t++) {
            peakSnr = Math.max(peakSnr, snr[t]);
            for (const k of rows) {
              if (db[t][k] > peakDb) {
                peakDb = db[t][k];
                peakHz = freqs[k];
              }
            }
          }
          detections.push({
            band: band.key,
            label: band.label,
            start_s: round(timeOf(start) - frameS / 2, 2),
            end_s: round(timeOf(end - 1) + frameS / 2, 2),
            peak_hz: round(peakHz, 1),
            snr_db: round(peakSnr, 1),
            confidence: round(Math.min(Math.max((peakSnr - thresholdDb) / 20 + 0.5, 0), 0.95), 2),
          });
        }
        start = -1;
      }
    }
  }

  return {
    sample_rate: rate,
    duration_s: round(samples.length / rate, 2),
    channels: audio.channels,
    detections: detections.sort((a, b) => a.start_s - b.start_s),
    band_energy_db: bandEnergy,
    notes,
    fileName,
    experimental: true,
  };
}
