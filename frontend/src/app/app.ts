import { ApplicationConfig, ChangeDetectionStrategy, Component, provideBrowserGlobalErrorListeners, provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { Routes, provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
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

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideHttpClient(withFetch()),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'top' }),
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
