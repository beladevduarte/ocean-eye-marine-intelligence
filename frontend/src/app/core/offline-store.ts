/**
 * Armazenamento local no aparelho (IndexedDB). Duas gavetas:
 * - outbox: registros de campo esperando sinal para ir ao servidor;
 * - cache: últimas respostas da API, para as telas abrirem sem internet.
 *
 * IndexedDB sobrevive a fechar o navegador e a reiniciar o aparelho, e aguenta muito mais
 * que o localStorage. Sem IndexedDB (navegação privada em alguns navegadores, testes), tudo
 * fica em memória só durante a visita.
 */
export type Drawer = 'outbox' | 'cache';

export interface LocalStore {
  get<T>(drawer: Drawer, key: string): Promise<T | undefined>;
  all<T>(drawer: Drawer): Promise<T[]>;
  put<T>(drawer: Drawer, key: string, value: T): Promise<void>;
  delete(drawer: Drawer, key: string): Promise<void>;
}

const DB_NAME = 'ocean-eye';
const DB_VERSION = 1;

export function openLocalStore(): LocalStore {
  if (typeof indexedDB === 'undefined') return memoryStore();
  return new IndexedDbStore();
}

class IndexedDbStore implements LocalStore {
  private db?: Promise<IDBDatabase>;

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        for (const name of ['outbox', 'cache'] satisfies Drawer[]) {
          if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.db;
  }

  private async run<T>(drawer: Drawer, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(drawer, mode);
      const req = op(tx.objectStore(drawer));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  get<T>(drawer: Drawer, key: string): Promise<T | undefined> {
    return this.run(drawer, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
  }

  all<T>(drawer: Drawer): Promise<T[]> {
    return this.run(drawer, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
  }

  async put<T>(drawer: Drawer, key: string, value: T): Promise<void> {
    await this.run(drawer, 'readwrite', (s) => s.put(value, key));
  }

  async delete(drawer: Drawer, key: string): Promise<void> {
    await this.run(drawer, 'readwrite', (s) => s.delete(key));
  }
}

/** Mesma interface, só em memória. Usada nos testes e quando o navegador não tem IndexedDB. */
export function memoryStore(): LocalStore {
  const drawers: Record<Drawer, Map<string, unknown>> = { outbox: new Map(), cache: new Map() };
  const copy = <T>(v: T): T => (v === undefined ? v : structuredClone(v));
  return {
    get: async <T>(d: Drawer, k: string) => copy(drawers[d].get(k) as T | undefined),
    all: async <T>(d: Drawer) => [...drawers[d].values()].map((v) => copy(v as T)),
    put: async <T>(d: Drawer, k: string, v: T) => void drawers[d].set(k, copy(v)),
    delete: async (d: Drawer, k: string) => void drawers[d].delete(k),
  };
}
