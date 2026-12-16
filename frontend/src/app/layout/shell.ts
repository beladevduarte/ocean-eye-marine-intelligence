import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, fromEvent, map } from 'rxjs';
import { DepthState, railPosition, zoneName } from '../core/depth';
import { OceanBackdrop } from './ocean-backdrop';

export interface Station {
  path: string;
  label: string;
  depth: number;
}

/** Os módulos são estações de mergulho: cada um mora numa profundidade. */
export const STATIONS: Station[] = [
  { path: '/painel', label: 'Painel', depth: 0 },
  { path: '/expedicoes', label: 'Expedições', depth: 5 },
  { path: '/mapa', label: 'Mapa', depth: 120 },
  { path: '/especies', label: 'Espécies', depth: 400 },
  { path: '/oceanografia', label: 'Oceanografia', depth: 700 },
  { path: '/acustica', label: 'Acústica', depth: 1000 },
];

const TICKS = [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, OceanBackdrop],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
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

    fromEvent(window, 'scroll', { passive: true })
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.scrolled.set(window.scrollY > 8));
  }
}
