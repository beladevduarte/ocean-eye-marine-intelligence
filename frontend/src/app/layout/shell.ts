import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, fromEvent, map } from 'rxjs';
import { DepthState, railPosition, zoneName } from '../core/depth';
import { Logbook } from '../core/logbook';
import { FieldSync } from '../core/field-sync';
import { DEMO_MODE } from '../demo/demo-mode';
import { OceanBackdrop } from './ocean-backdrop';
import { SonarSearch } from './sonar-search';
import { STATIONS } from './stations';

export { STATIONS, type Station } from './stations';

const TICKS = [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, OceanBackdrop, SonarSearch],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:pointerdown)': 'ripple($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly depth = inject(DepthState);

  protected readonly stations = STATIONS.map((s) => ({ ...s, y: railPosition(s.depth) * 100 }));
  protected readonly ticks = TICKS.map((m) => ({ m, y: railPosition(m) * 100, major: [0, 10, 100, 1000].includes(m) }));
  protected readonly zone = computed(() => zoneName(this.depth.meters()));
  protected readonly marker = computed(() => railPosition(this.depth.meters()) * 100);
  protected readonly aboveWater = computed(() => this.depth.waterline() > 0.08);
  protected readonly scrolled = signal(false);
  protected readonly help = signal(false);
  protected readonly sonar = signal(false);
  protected readonly logbook = inject(Logbook);
  protected readonly sync = inject(FieldSync);
  /** Na demonstração online, um aviso fixo diz de onde vêm os dados. */
  protected readonly demo = DEMO_MODE;
  protected readonly shortcuts = [
    { keys: 'Ctrl K', label: 'Sonar: buscar um animal ou um módulo' },
    ...STATIONS.map((s, i) => ({ keys: String(i + 1), label: `Ir para ${s.label} (${s.depth.toLocaleString('pt-BR')} m)` })),
    { keys: '/', label: 'Buscar no catálogo' },
    { keys: '?', label: 'Mostrar ou esconder estes atalhos' },
    { keys: 'Esc', label: 'Fechar janelas e limpar a busca' },
  ];

  constructor() {
    // A profundidade de cada tela vem do "data" da rota; o painel ajusta a dele pela rolagem.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        map(() => {
          let r = this.route;
          while (r.firstChild) r = r.firstChild;
          return r.snapshot.data as { depth?: number };
        }),
        takeUntilDestroyed(),
      )
      .subscribe((data) => {
        this.depth.set(data.depth ?? 0);
        if ((data.depth ?? 0) > 0) this.depth.waterline.set(0);
      });

    // Fecha a ajuda de atalhos ao trocar de tela.
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => {
      this.help.set(false);
      this.sonar.set(false);
    });

    fromEvent(window, 'scroll', { passive: true })
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.scrolled.set(window.scrollY > 8));
  }

  /** 1 a 6 levam aos módulos; ? abre a ajuda. Nada disso dispara enquanto se digita. */
  protected onKey(event: KeyboardEvent): void {
    // Ctrl+K (ou Cmd+K) abre o sonar de qualquer lugar, inclusive de dentro de um campo.
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.help.set(false);
      this.sonar.update((v) => !v);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || this.sonar()) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    if (event.key === '?') {
      event.preventDefault();
      this.help.update((v) => !v);
      return;
    }
    if (event.key === 'Escape' && this.help()) {
      this.help.set(false);
      return;
    }
    // O jogo de fotos usa 1 a 4 para responder.
    if (document.querySelector('app-species-quiz')) return;
    const station = STATIONS[Number(event.key) - 1];
    if (station && /^[1-9]$/.test(event.key)) {
      event.preventDefault();
      this.router.navigateByUrl(station.path);
    }
  }

  /** Onda na água: um anel se abre a partir do ponto clicado em botões, chips e cards. */
  protected ripple(event: PointerEvent): void {
    if (event.button !== 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const host = (event.target as HTMLElement | null)?.closest<HTMLElement>('.btn, .chip, a.card, .option, .sorter button');
    if (!host) return;
    const box = host.getBoundingClientRect();
    const size = Math.max(box.width, box.height) * 2;
    const wave = document.createElement('span');
    wave.className = 'ripple';
    wave.style.width = wave.style.height = `${size}px`;
    wave.style.left = `${event.clientX - box.left - size / 2}px`;
    wave.style.top = `${event.clientY - box.top - size / 2}px`;
    host.appendChild(wave);
    wave.addEventListener('animationend', () => wave.remove(), { once: true });
  }
}
