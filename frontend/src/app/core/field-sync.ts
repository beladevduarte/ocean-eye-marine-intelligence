import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { Observable, Subject, catchError, firstValueFrom, from, of, switchMap, tap, throwError } from 'rxjs';
import { OceanEyeApi } from './api.service';
import { NewObservation, SpeciesGroup } from './models';
import { LocalStore, openLocalStore } from './offline-store';

/**
 * Modo offline das expedições. Todo avistamento é gravado primeiro no aparelho e só depois
 * enviado: com sinal, sai na hora; sem sinal, espera na fila e vai sozinho quando a conexão
 * voltar. Cada registro leva um clientId gerado aqui, então reenviar nunca duplica no servidor.
 */

export type QueueState = 'pending' | 'sending' | 'rejected';

export interface QueuedObservation {
  clientId: string;
  expeditionId: number;
  body: NewObservation;
  /** Para mostrar na fila sem precisar da API. */
  speciesName: string;
  group: SpeciesGroup;
  queuedAt: string;
  attempts: number;
  state: QueueState;
  problems: string[];
}

/** O que fazer depois de uma tentativa de envio. */
export type Outcome = 'saved' | 'retry' | 'rejected';

/**
 * Sem resposta, tempo esgotado, limite de requisições ou erro do servidor: tenta de novo depois.
 * Falta de chave também espera na fila: o registro está certo, quem precisa mudar é o aparelho.
 * Erro de validação, missão inexistente ou conflito: não adianta repetir, precisa de alguém olhar.
 */
export function outcomeOf(error: unknown): Exclude<Outcome, 'saved'> {
  if (!(error instanceof HttpErrorResponse)) return 'retry';
  if (error.status === 0 || error.status === 401 || error.status === 408 || error.status === 429 || error.status >= 500) return 'retry';
  return 'rejected';
}

export function problemsOf(error: unknown): string[] {
  if (error instanceof HttpErrorResponse) {
    const errors = error.error?.errors as Record<string, string[]> | undefined;
    if (errors) return Object.values(errors).flat();
    if (error.status === 401) return ['A API exige uma chave para gravar dados.'];
    if (error.status === 404) return ['A missão não existe mais no servidor.'];
    if (error.error?.title) return [error.error.title as string];
  }
  return ['O servidor recusou este registro.'];
}

export function newClientId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // Contexto sem HTTPS: UUID v4 com Math.random, suficiente para identificar um registro de campo.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export type Sender = (item: QueuedObservation) => Promise<unknown>;

/** A fila em si, sem Angular: guarda, envia em ordem e decide o que fazer com cada resposta. */
export class FieldQueue {
  readonly items = signal<QueuedObservation[]>([]);
  readonly syncing = signal(false);
  readonly lastSyncAt = signal<string | null>(null);
  readonly lastFailure = signal<string | null>(null);
  readonly sent = new Subject<QueuedObservation>();
  private loaded?: Promise<void>;

  constructor(private readonly store: LocalStore, private readonly send: Sender) {}

  load(): Promise<void> {
    this.loaded ??= this.store.all<QueuedObservation>('outbox').then((saved) => {
      // Um envio interrompido (aba fechada no meio) volta para a fila.
      const items = saved.map((i) => (i.state === 'sending' ? { ...i, state: 'pending' as const } : i));
      this.items.set(items.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt)));
    });
    return this.loaded;
  }

  async add(item: Omit<QueuedObservation, 'queuedAt' | 'attempts' | 'state' | 'problems'>, now = new Date()): Promise<QueuedObservation> {
    await this.load();
    const queued: QueuedObservation = { ...item, queuedAt: now.toISOString(), attempts: 0, state: 'pending', problems: [] };
    await this.store.put('outbox', queued.clientId, queued);
    this.items.update((list) => [...list, queued]);
    return queued;
  }

  /** Envia o que está pendente, na ordem em que foi registrado. Para na primeira falha de conexão. */
  async flush(now: () => Date = () => new Date()): Promise<void> {
    await this.load();
    if (this.syncing()) return;
    this.syncing.set(true);
    try {
      // Registros feitos durante um envio entram na próxima volta, sem esperar o próximo ciclo.
      const tried = new Set<string>();
      let next: QueuedObservation | undefined;
      while ((next = this.items().find((i) => i.state === 'pending' && !tried.has(i.clientId)))) {
        const item = next;
        tried.add(item.clientId);
        await this.save({ ...item, state: 'sending', attempts: item.attempts + 1 });
        try {
          await this.send(item);
          await this.store.delete('outbox', item.clientId);
          this.items.update((list) => list.filter((i) => i.clientId !== item.clientId));
          this.lastSyncAt.set(now().toISOString());
          this.lastFailure.set(null);
          this.sent.next(item);
        } catch (error) {
          if (outcomeOf(error) === 'retry') {
            await this.save({ ...item, state: 'pending', attempts: item.attempts + 1 });
            this.lastFailure.set(now().toISOString());
            return;
          }
          await this.save({ ...item, state: 'rejected', attempts: item.attempts + 1, problems: problemsOf(error) });
        }
      }
    } finally {
      this.syncing.set(false);
    }
  }

  async retry(clientId: string): Promise<void> {
    const item = this.items().find((i) => i.clientId === clientId);
    if (item) await this.save({ ...item, state: 'pending', problems: [] });
  }

  async discard(clientId: string): Promise<void> {
    await this.store.delete('outbox', clientId);
    this.items.update((list) => list.filter((i) => i.clientId !== clientId));
  }

  private async save(item: QueuedObservation): Promise<void> {
    await this.store.put('outbox', item.clientId, item);
    this.items.update((list) => list.map((i) => (i.clientId === item.clientId ? item : i)));
  }
}

export const LOCAL_STORE = new InjectionToken<LocalStore>('LocalStore', { providedIn: 'root', factory: openLocalStore });

/** Liga a fila ao navegador: estado da conexão, tentativas periódicas e cache de leitura. */
@Injectable({ providedIn: 'root' })
export class FieldSync {
  private readonly api = inject(OceanEyeApi);
  private readonly store = inject(LOCAL_STORE);
  readonly queue = new FieldQueue(this.store, (item) =>
    firstValueFrom(this.api.addObservation(item.expeditionId, item.body)));

  readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  readonly pending = computed(() => this.queue.items().filter((i) => i.state !== 'rejected').length);
  readonly rejected = computed(() => this.queue.items().filter((i) => i.state === 'rejected').length);
  /** Alguma tela foi aberta com dados guardados no aparelho, não com dados novos da API. */
  readonly fromCache = signal(false);
  readonly sent = this.queue.sent.asObservable();

  constructor() {
    const retry = () => void this.queue.flush();
    const goOnline = () => {
      this.online.set(true);
      retry();
    };
    const goOffline = () => this.online.set(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    // Rádio do barco ou satélite podem voltar sem o navegador avisar: tenta de tempos em tempos.
    const timer = setInterval(() => {
      if (this.pending() > 0) retry();
    }, 20_000);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      clearInterval(timer);
    });
    void this.queue.load().then(retry);
  }

  async record(expeditionId: number, body: NewObservation, speciesName: string, group: SpeciesGroup): Promise<'sent' | 'queued'> {
    await this.queue.add({ clientId: body.clientId, expeditionId, body, speciesName, group });
    await this.queue.flush();
    return this.queue.items().some((i) => i.clientId === body.clientId) ? 'queued' : 'sent';
  }

  forExpedition(expeditionId: number | null): QueuedObservation[] {
    return this.queue.items().filter((i) => i.expeditionId === expeditionId);
  }

  async retry(clientId: string): Promise<void> {
    await this.queue.retry(clientId);
    await this.queue.flush();
  }

  discard(clientId: string): Promise<void> {
    return this.queue.discard(clientId);
  }

  /**
   * Leitura que sobrevive sem internet: guarda cada resposta boa no aparelho e, se a API não
   * responder, devolve a última guardada. Erros de verdade (404, 400) continuam sendo erros.
   */
  cached<T>(key: string, source: Observable<T>): Observable<T> {
    return source.pipe(
      tap((value) => {
        this.fromCache.set(false);
        void this.store.put('cache', key, value);
      }),
      catchError((error: unknown) => {
        if (outcomeOf(error) !== 'retry') return throwError(() => error);
        return from(this.store.get<T>('cache', key)).pipe(
          switchMap((saved) => (saved === undefined ? throwError(() => error) : of(saved))),
          tap(() => this.fromCache.set(true)),
        );
      }),
    );
  }
}
