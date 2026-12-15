import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { DepthState, zoneName } from '../core/depth';
import { OceanBackdrop } from './ocean-backdrop';

interface NavItem {
  path: string;
  label: string;
  depth: number;
  icon: string;
  soon?: boolean;
}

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

  protected readonly nav: NavItem[] = [
    { path: '/painel', label: 'Painel', depth: 0, icon: 'M3 12h4l3-8 4 16 3-8h4' },
    { path: '/expedicoes', label: 'Expedições', depth: 5, icon: 'M3 17l2 3h14l2-3M5 17l2-7h10l2 7M12 3v7M12 3l5 4h-5', soon: true },
    { path: '/mapa', label: 'Mapa de biodiversidade', depth: 120, icon: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14' },
    { path: '/especies', label: 'Espécies', depth: 400, icon: 'M2 12c3-5 8-7 13-5 2 1 4 3 5 5-1 2-3 4-5 5-5 2-10 0-13-5zM20 12l2-3v6l-2-3M15 11h.01' },
    { path: '/oceanografia', label: 'Oceanografia', depth: 700, icon: 'M2 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 20c2-2 4-2 6 0s4 2 6 0 4-2 6 0', soon: true },
    { path: '/acustica', label: 'Acústica', depth: 1000, icon: 'M3 12h2M7 8v8M11 4v16M15 7v10M19 10v4M21 12h0', soon: true },
  ];

  protected readonly zone = computed(() => zoneName(this.depth.meters()));
  protected readonly gaugePosition = computed(() => {
    const m = this.depth.meters();
    return m <= 0 ? 0 : Math.min(100, (Math.log10(1 + m) / 3) * 100);
  });

  constructor() {
    // A profundidade de cada tela vem do "data" da rota.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        map(() => {
          let r = this.route;
          while (r.firstChild) r = r.firstChild;
          return r.snapshot.data as { depth?: number; zoneLabel?: string };
        }),
        takeUntilDestroyed(),
      )
      .subscribe((data) => this.depth.set(data.depth ?? 0, data.zoneLabel ?? ''));
  }
}
