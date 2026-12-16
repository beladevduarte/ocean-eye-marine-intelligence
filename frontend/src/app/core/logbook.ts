import { Injectable, computed, signal } from '@angular/core';

const KEY = 'ocean-eye.diario';

/** Lê a lista salva, ignorando qualquer coisa que não seja uma lista de números. */
export function parseLogbook(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? [...new Set(value.filter((v): v is number => Number.isInteger(v)))] : [];
  } catch {
    return [];
  }
}

/**
 * Diário de mergulho: as espécies que a pessoa marcou como avistadas. Fica só no navegador
 * (localStorage), sem conta e sem enviar nada ao servidor.
 */
@Injectable({ providedIn: 'root' })
export class Logbook {
  private readonly ids = signal<readonly number[]>(parseLogbook(read()));

  readonly count = computed(() => this.ids().length);
  readonly seen = computed(() => new Set(this.ids()));

  has(id: number): boolean {
    return this.seen().has(id);
  }

  toggle(id: number): void {
    this.ids.update((list) => (list.includes(id) ? list.filter((v) => v !== id) : [...list, id]));
    try {
      localStorage.setItem(KEY, JSON.stringify(this.ids()));
    } catch {
      // Modo privado ou armazenamento cheio: o diário vale só para esta visita.
    }
  }
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
