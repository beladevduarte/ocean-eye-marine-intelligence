import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { OceanEyeApi } from '../../core/api.service';
import { MonoAudio, Spectrogram, SyntheticKind, encodeWav, freqToY, parseWav, spectrogram, synthesize, yToFreq } from '../../core/audio';
import { AcousticAnalysis } from '../../core/models';

/** Faixas usadas pelo serviço Python, repetidas aqui para a legenda. */
export const BANDS = [
  { key: 'fin-blue', label: 'Baleia-fin / azul', range: '15–45 Hz', low: 15, high: 45, color: '#ffb067' },
  { key: 'humpback', label: 'Jubarte', range: '100 Hz–2 kHz', low: 100, high: 2000, color: '#7ce0c3' },
  { key: 'dolphin-whistle', label: 'Assobio de golfinho', range: '5–20 kHz', low: 5000, high: 20000, color: '#f7a3c8' },
];

const SAMPLES: { kind: SyntheticKind; label: string; hint: string }[] = [
  { kind: 'humpback', label: 'Canto de jubarte', hint: '6 s · 16 kHz' },
  { kind: 'dolphin', label: 'Assobios de golfinho', hint: '4 s · 48 kHz' },
  { kind: 'fin', label: 'Pulsos de baleia-fin', hint: '12 s · 2 kHz · infrassom' },
];

/** Paleta do espectrograma: do escuro do fundo do mar à espuma. */
const STOPS: [number, number, number][] = [
  [2, 9, 18], [6, 40, 66], [14, 92, 120], [44, 160, 160], [150, 222, 190], [250, 244, 214],
];

function colorAt(v: number): [number, number, number] {
  const x = Math.min(Math.max(v, 0), 1) * (STOPS.length - 1);
  const i = Math.min(Math.floor(x), STOPS.length - 2);
  const f = x - i;
  const a = STOPS[i];
  const b = STOPS[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export function formatHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1).replace('.', ',')} kHz` : `${Math.round(hz)} Hz`;
}

@Component({
  selector: 'app-acoustics',
  templateUrl: './acoustics.html',
  styleUrl: './acoustics.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Acoustics {
  private readonly api = inject(OceanEyeApi);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly player = viewChild<ElementRef<HTMLAudioElement>>('player');

  /** `?exemplo=jubarte|golfinho|fin` abre a tela já com um sinal carregado. */
  readonly exemplo = input<string>();

  protected readonly SAMPLES = SAMPLES;
  protected readonly BANDS = BANDS;
  protected readonly formatHz = formatHz;

  protected readonly name = signal<string | null>(null);
  protected readonly audio = signal<MonoAudio | null>(null);
  protected readonly spec = signal<Spectrogram | null>(null);
  protected readonly audioUrl = signal<string | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly dragging = signal(false);

  protected readonly analysis = signal<AcousticAnalysis | null>(null);
  protected readonly analyzing = signal(false);
  protected readonly serviceError = signal<string | null>(null);

  protected readonly playing = signal(false);
  protected readonly position = signal(0);
  protected readonly speed = signal(1);
  protected readonly cursor = signal<{ x: number; y: number; time: number; hz: number } | null>(null);

  protected readonly duration = computed(() => {
    const a = this.audio();
    return a ? a.samples.length / a.rate : 0;
  });
  protected readonly maxHz = computed(() => (this.audio()?.rate ?? 16000) / 2);
  protected readonly minHz = computed(() => Math.max((this.spec()?.binHz ?? 4) * 2, this.maxHz() / 2000));

  protected readonly freqTicks = computed(() => {
    const min = this.minHz();
    const max = this.maxHz();
    return [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]
      .filter((hz) => hz >= min * 1.2 && hz <= max * 0.95)
      .map((hz) => ({ hz, y: freqToY(hz, min, max) * 100, label: formatHz(hz) }));
  });

  protected readonly timeTicks = computed(() => {
    const d = this.duration();
    if (!d) return [];
    const step = d > 60 ? 10 : d > 20 ? 5 : d > 8 ? 2 : 1;
    return Array.from({ length: Math.floor(d / step) + 1 }, (_, i) => ({ t: i * step, x: ((i * step) / d) * 100 }));
  });

  protected readonly boxes = computed(() => {
    const a = this.analysis();
    const d = this.duration();
    if (!a || !d) return [];
    return a.detections.map((det, i) => {
      const band = BANDS.find((b) => b.key === det.band)!;
      const top = freqToY(Math.min(band.high, this.maxHz()), this.minHz(), this.maxHz());
      const bottom = freqToY(band.low, this.minHz(), this.maxHz());
      return {
        ...det,
        i,
        color: band.color,
        left: (det.start_s / d) * 100,
        width: (Math.max(det.end_s - det.start_s, 0.05) / d) * 100,
        top: top * 100,
        height: Math.max((bottom - top) * 100, 2),
      };
    });
  });

  protected readonly highlighted = signal<number | null>(null);

  constructor() {
    afterNextRender(() => {
      const kind = { jubarte: 'humpback', golfinho: 'dolphin', fin: 'fin' }[this.exemplo() ?? ''] as SyntheticKind | undefined;
      if (kind) this.loadSample(kind);
    });

    effect(() => {
      const spec = this.spec();
      const el = this.canvas()?.nativeElement;
      if (spec && el) this.draw(el, spec);
    });

    effect(() => {
      const el = this.player()?.nativeElement;
      if (el) el.playbackRate = this.speed();
    });

    let frame = 0;
    const tick = () => {
      const el = this.player()?.nativeElement;
      if (el && !el.paused) this.position.set(el.currentTime);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(frame);
      const url = this.audioUrl();
      if (url) URL.revokeObjectURL(url);
    });
  }

  protected loadSample(kind: SyntheticKind): void {
    const audio = synthesize(kind);
    const sample = SAMPLES.find((s) => s.kind === kind)!;
    this.use(audio, `${sample.label.toLowerCase().replace(/\s+/g, '-')}-sintetico.wav`, new Blob([encodeWav(audio.samples, audio.rate)], { type: 'audio/wav' }));
    if (kind === 'fin') this.speed.set(10);
  }

  protected async onFile(file: File | undefined): Promise<void> {
    this.dragging.set(false);
    if (!file) return;
    this.loadError.set(null);
    if (file.size > 25 * 1024 * 1024) {
      this.loadError.set('O arquivo passa de 25 MB. Corte um trecho menor.');
      return;
    }
    try {
      const audio = parseWav(await file.arrayBuffer());
      this.use(audio, file.name, file);
    } catch (e) {
      this.loadError.set(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.');
    }
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    void this.onFile(event.dataTransfer?.files?.[0]);
  }

  protected toggle(): void {
    const el = this.player()?.nativeElement;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }

  protected seek(event: PointerEvent): void {
    const el = this.player()?.nativeElement;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (!el) return;
    el.currentTime = ((event.clientX - rect.left) / rect.width) * this.duration();
    this.position.set(el.currentTime);
  }

  protected hover(event: PointerEvent): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    this.cursor.set({ x: x * 100, y: y * 100, time: x * this.duration(), hz: yToFreq(y, this.minHz(), this.maxHz()) });
  }

  protected jumpTo(seconds: number): void {
    const el = this.player()?.nativeElement;
    if (!el) return;
    el.currentTime = Math.max(0, seconds - 0.2);
    void el.play();
  }

  private use(audio: MonoAudio, name: string, blob: Blob): void {
    const old = this.audioUrl();
    if (old) URL.revokeObjectURL(old);
    this.player()?.nativeElement.pause();
    this.speed.set(1);
    this.name.set(name);
    this.audio.set(audio);
    this.spec.set(spectrogram(audio));
    this.audioUrl.set(URL.createObjectURL(blob));
    this.position.set(0);
    this.analysis.set(null);
    this.analyze(blob, name);
  }

  private analyze(blob: Blob, name: string): void {
    this.analyzing.set(true);
    this.serviceError.set(null);
    this.api.analyzeAudio(blob, name).subscribe({
      next: (result) => {
        this.analysis.set(result);
        this.analyzing.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.analyzing.set(false);
        this.serviceError.set(
          e.status === 503 || e.status === 0 || e.status === 504
            ? 'O serviço de detecção (Python) não está rodando. O espectrograma acima é calculado no navegador e continua valendo.'
            : (e.error?.detail ?? 'Não foi possível analisar o arquivo.'),
        );
      },
    });
  }

  /** Desenha o espectrograma com eixo de frequência logarítmico. */
  private draw(canvas: HTMLCanvasElement, spec: Spectrogram): void {
    const width = Math.min(spec.frames.length, 1600);
    const height = 360;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(width, height);
    const floor = Math.max(spec.min, spec.max - 80);
    const range = spec.max - floor;
    const minHz = this.minHz();
    const maxHz = this.maxHz();
    const binFor = Array.from({ length: height }, (_, y) =>
      Math.min(spec.frames[0].length - 1, Math.round(yToFreq(y / (height - 1), minHz, maxHz) / spec.binHz)));

    for (let x = 0; x < width; x++) {
      const frame = spec.frames[Math.floor((x / width) * spec.frames.length)];
      for (let y = 0; y < height; y++) {
        const v = (frame[binFor[y]] - floor) / range;
        const [r, g, b] = colorAt(v * v * 1.15);
        const p = (y * width + x) * 4;
        image.data[p] = r;
        image.data[p + 1] = g;
        image.data[p + 2] = b;
        image.data[p + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }
}
