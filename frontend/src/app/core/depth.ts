import { Injectable, signal } from '@angular/core';

/**
 * Cada módulo do Ocean Eye "fica" numa profundidade. Navegar entre telas é descer ou
 * subir na coluna d'água: o fundo escurece, a luz do sol some e a bioluminescência aparece.
 */
export interface DepthZone {
  meters: number;
  zone: string;
}

export const ZONES = [
  { from: 0, name: 'Superfície' },
  { from: 1, name: 'Zona epipelágica' },
  { from: 200, name: 'Zona mesopelágica' },
  { from: 1000, name: 'Zona batipelágica' },
] as const;

export function zoneName(meters: number): string {
  return [...ZONES].reverse().find((z) => meters >= z.from)!.name;
}

/** 0 na superfície, 1 em 1.000 m ou mais. Escala logarítmica, como a luz que se perde na água. */
export function darkness(meters: number): number {
  if (meters <= 0) return 0;
  return Math.min(1, Math.log10(1 + meters) / 3);
}

@Injectable({ providedIn: 'root' })
export class DepthState {
  readonly meters = signal(0);
  readonly label = signal('Ponte de comando');

  set(meters: number, label: string): void {
    this.meters.set(meters);
    this.label.set(label);
  }
}
