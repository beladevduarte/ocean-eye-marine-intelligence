import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { localProblems } from '../pages/expeditions/expeditions';
import { FieldQueue, QueuedObservation, newClientId, outcomeOf, problemsOf } from './field-sync';
import { NewObservation } from './models';
import { memoryStore } from './offline-store';

function body(clientId: string, extra: Partial<NewObservation> = {}): NewObservation {
  return {
    speciesId: 3,
    observedAt: '2026-12-17T14:00:00.000Z',
    latitude: -23.1,
    longitude: -44.2,
    individuals: 2,
    behavior: 'Alimentação',
    notes: null,
    observer: 'AB',
    waterTemperatureC: null,
    equipment: 'Binóculo 7x50',
    clientId,
    ...extra,
  };
}

const record = (id: string, expeditionId = 1) => ({ clientId: id, expeditionId, body: body(id), speciesName: 'Boto-cinza', group: 'dolphin' as const });
const offline = () => new HttpErrorResponse({ status: 0 });
const invalid = () => new HttpErrorResponse({ status: 400, error: { errors: { observer: ['Informe quem observou.'] } } });

describe('outcomeOf', () => {
  it('tenta de novo sem conexão, com tempo esgotado ou erro do servidor', () => {
    for (const status of [0, 408, 429, 500, 502, 503]) expect(outcomeOf(new HttpErrorResponse({ status }))).toBe('retry');
    expect(outcomeOf(new Error('rede caiu'))).toBe('retry');
  });

  it('não insiste quando o servidor recusa o conteúdo', () => {
    for (const status of [400, 404, 409, 422]) expect(outcomeOf(new HttpErrorResponse({ status }))).toBe('rejected');
  });

  it('explica a recusa com as mensagens da API', () => {
    expect(problemsOf(invalid())).toEqual(['Informe quem observou.']);
    expect(problemsOf(new HttpErrorResponse({ status: 404 }))).toEqual(['A missão não existe mais no servidor.']);
  });
});

describe('FieldQueue', () => {
  it('sem sinal, guarda o registro e não perde nada', async () => {
    const store = memoryStore();
    const queue = new FieldQueue(store, async () => { throw offline(); });

    await queue.add(record('a'));
    await queue.flush();

    expect(queue.items()).toHaveLength(1);
    expect(queue.items()[0].state).toBe('pending');
    expect(queue.items()[0].attempts).toBe(1);
    expect(await store.all('outbox')).toHaveLength(1);
  });

  it('quando o sinal volta, envia tudo na ordem em que foi registrado e esvazia a fila', async () => {
    const store = memoryStore();
    let online = false;
    const sent: string[] = [];
    const queue = new FieldQueue(store, async (item) => {
      if (!online) throw offline();
      sent.push(item.clientId);
    });

    await queue.add(record('primeiro'), new Date('2026-12-17T10:00:00Z'));
    await queue.add(record('segundo'), new Date('2026-12-17T10:05:00Z'));
    await queue.flush();
    expect(sent).toEqual([]);

    online = true;
    await queue.flush();

    expect(sent).toEqual(['primeiro', 'segundo']);
    expect(queue.items()).toEqual([]);
    expect(await store.all('outbox')).toEqual([]);
  });

  it('a fila sobrevive a fechar o app: outra instância lê o que ficou guardado', async () => {
    const store = memoryStore();
    await new FieldQueue(store, async () => { throw offline(); }).add(record('guardado'));

    const reopened = new FieldQueue(store, async () => undefined);
    await reopened.load();

    expect(reopened.items().map((i) => i.clientId)).toEqual(['guardado']);
  });

  it('um envio interrompido no meio volta a ser pendente ao reabrir', async () => {
    const store = memoryStore();
    const stuck: QueuedObservation = { ...record('meio'), queuedAt: '2026-12-17T10:00:00Z', attempts: 1, state: 'sending', problems: [] };
    await store.put('outbox', stuck.clientId, stuck);

    const queue = new FieldQueue(store, async () => undefined);
    await queue.load();

    expect(queue.items()[0].state).toBe('pending');
  });

  it('registro recusado sai da frente da fila e espera alguém decidir', async () => {
    const store = memoryStore();
    const sent: string[] = [];
    const queue = new FieldQueue(store, async (item) => {
      if (item.clientId === 'ruim') throw invalid();
      sent.push(item.clientId);
    });

    await queue.add(record('ruim'), new Date('2026-12-17T10:00:00Z'));
    await queue.add(record('bom'), new Date('2026-12-17T10:01:00Z'));
    await queue.flush();

    expect(sent).toEqual(['bom']);
    expect(queue.items()).toHaveLength(1);
    expect(queue.items()[0]).toMatchObject({ clientId: 'ruim', state: 'rejected', problems: ['Informe quem observou.'] });

    await queue.flush();
    expect(queue.items()[0].attempts).toBe(1);

    await queue.discard('ruim');
    expect(queue.items()).toEqual([]);
  });

  it('sem a chave da API o registro continua na fila, sem ser recusado', async () => {
    let authorized = false;
    const queue = new FieldQueue(memoryStore(), async () => {
      if (!authorized) throw new HttpErrorResponse({ status: 401 });
    });

    await queue.add(record('x'));
    await queue.flush();
    expect(queue.items()[0]).toMatchObject({ state: 'pending', attempts: 1 });

    authorized = true;
    await queue.flush();
    expect(queue.items()).toEqual([]);
  });

  it('avisa cada registro que subiu, para a tela recarregar', async () => {
    const queue = new FieldQueue(memoryStore(), async () => undefined);
    const announced: string[] = [];
    queue.sent.subscribe((i) => announced.push(i.clientId));

    await queue.add(record('x'));
    await queue.flush();

    expect(announced).toEqual(['x']);
  });
});

describe('newClientId', () => {
  it('gera identificadores no formato UUID e diferentes entre si', () => {
    const a = newClientId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newClientId()).not.toBe(a);
  });
});

describe('localProblems', () => {
  const now = new Date('2026-12-17T15:00:00Z');

  it('aceita um registro completo', () => {
    expect(localProblems(body('ok'), '2026-12-17T11:30', now)).toEqual([]);
  });

  it('acusa no aparelho o que o servidor recusaria, sem esperar o sinal', () => {
    const problems = localProblems(
      body('x', { speciesId: 0, latitude: 95, individuals: 0, observer: ' ', waterTemperatureC: 60, equipment: 'x'.repeat(121) }),
      '2026-12-20T10:00',
      now,
    );
    expect(problems).toHaveLength(7);
  });
});
