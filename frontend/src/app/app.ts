import { ApplicationConfig, ChangeDetectionStrategy, Component, isDevMode, provideBrowserGlobalErrorListeners, provideZonelessChangeDetection } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { accessKeyInterceptor } from './core/access-key';
import { demoInterceptor } from './demo/demo-interceptor';
import { ActivatedRouteSnapshot, Routes, ViewTransitionInfo, provideRouter, withComponentInputBinding, withInMemoryScrolling, withViewTransitions } from '@angular/router';
import { Shell } from './layout/shell';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'painel' },
  { path: 'painel', loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard), data: { depth: 0 } },
  { path: 'expedicoes', loadComponent: () => import('./pages/expeditions/expeditions').then((m) => m.Expeditions), data: { depth: 5 } },
  { path: 'mapa', loadComponent: () => import('./pages/map/biodiversity-map').then((m) => m.BiodiversityMap), data: { depth: 120 } },
  { path: 'especies', loadComponent: () => import('./pages/species/species-list').then((m) => m.SpeciesList), data: { depth: 400 } },
  { path: 'especies/:id', loadComponent: () => import('./pages/species/species-detail').then((m) => m.SpeciesDetail), data: { depth: 400 } },
  { path: 'oceanografia', loadComponent: () => import('./pages/oceanography/oceanography').then((m) => m.Oceanography), data: { depth: 700 } },
  { path: 'acustica', loadComponent: () => import('./pages/acoustics/acoustics').then((m) => m.Acoustics), data: { depth: 1000 } },
  { path: '**', redirectTo: 'painel' },
];

function depthOf(route: ActivatedRouteSnapshot): number {
  let r = route;
  while (r.firstChild) r = r.firstChild;
  return (r.data['depth'] as number | undefined) ?? 0;
}

/**
 * Indo para uma tela mais funda o conteúdo sobe (a gente afunda); voltando para o raso ele
 * desce. O CSS lê a direção em html[data-dive].
 */
export function diveDirection(from: number, to: number): 'down' | 'up' | 'level' {
  return to > from ? 'down' : to < from ? 'up' : 'level';
}

function markDirection({ transition, from, to }: ViewTransitionInfo): void {
  const root = document.documentElement;
  root.dataset['dive'] = diveDirection(depthOf(from), depthOf(to));
  transition.finished.finally(() => delete root.dataset['dive']);
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideHttpClient(withFetch(), withInterceptors([demoInterceptor, accessKeyInterceptor])),
    // Guarda o app no aparelho: depois da primeira visita, abre mesmo sem internet (no barco, por exemplo).
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'top' }),
      withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated: markDirection }),
    ),
  ],
};

@Component({
  selector: 'app-root',
  imports: [Shell],
  template: `<app-shell />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
