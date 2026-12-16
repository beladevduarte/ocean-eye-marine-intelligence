import { Injectable, signal } from '@angular/core';

/**
 * Cada módulo do Ocean Eye "fica" numa profundidade. Navegar entre telas é descer ou
 * subir na coluna d'água: o fundo escurece, a luz do sol some e a bioluminescência aparece.
 * No painel, a profundidade acompanha a rolagem: a página é um mergulho.
 */
export const ZONES = [
  { from: 0, name: 'Superfície' },
  { from: 1, name: 'Zona epipelágica' },
  { from: 200, name: 'Zona mesopelágica' },
  { from: 1000, name: 'Zona batipelágica' },
] as const;

export function zoneName(meters: number): string {
  return [...ZONES].reverse().find((z) => meters >= z.from)!.name;
}

/** Posição na régua de profundidade (0 a 1): escala logarítmica até 1.000 m. */
export function railPosition(meters: number): number {
  if (meters <= 0) return 0;
  return Math.min(1, Math.log10(1 + meters) / 3);
}

/**
 * 0 na superfície, 1 em 1.000 m ou mais. A curva segura a luz nas primeiras dezenas de
 * metros e escurece de vez depois dos 200 m, onde começa a zona de penumbra.
 */
export function darkness(meters: number): number {
  return Math.pow(railPosition(meters), 1.6);
}

@Injectable({ providedIn: 'root' })
export class DepthState {
  readonly meters = signal(0);
  /**
   * Altura da linha d'água como fração da tela (0 = já submerso). Só o painel começa acima
   * da superfície; as outras telas ficam embaixo d'água.
   */
  readonly waterline = signal(0);

  set(meters: number): void {
    this.meters.set(Math.max(0, Math.round(meters)));
  }
}
