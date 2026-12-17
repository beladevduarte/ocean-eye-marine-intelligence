import { HttpErrorResponse, HttpEvent, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, defer, delay, from, throwError } from 'rxjs';
import { DEMO_MODE } from './demo-mode';
import type { DemoBackend, DemoSnapshot } from './demo-backend';

const PREFIX = '/api/v1';
let backend: Promise<DemoBackend> | null = null;

/** Carrega o retrato de dados e o código da demonstração só quando a primeira chamada chega. */
function demoBackend(): Promise<DemoBackend> {
  backend ??= Promise.all([
    import('./demo-backend'),
    fetch(new URL('demo-data/snapshot.json', document.baseURI)).then((r) => {
      if (!r.ok) throw new Error(`Retrato da demonstração: HTTP ${r.status}`);
      return r.json() as Promise<DemoSnapshot>;
    }),
  ]).then(([module, snapshot]) => new module.DemoBackend(snapshot, localStorage));
  backend.catch(() => (backend = null));
  return backend;
}

async function respond(request: HttpRequest<unknown>): Promise<HttpEvent<unknown>> {
  const { DemoError } = await import('./demo-backend');
  const target = new URL(request.url, document.baseURI);
  const path = target.pathname.slice(target.pathname.indexOf(PREFIX) + PREFIX.length);
  const params: Record<string, string> = {};
  for (const key of request.params.keys()) params[key] = request.params.get(key)!;
  target.searchParams.forEach((value, key) => (params[key] = value));

  const api = await demoBackend();
  try {
    if (request.method === 'POST' && path === '/acoustics/analyze') return await analyze(request);
    const result = api.handle({ method: request.method, path, params, body: request.body });
    return new HttpResponse({ status: result.status, body: result.body, url: request.url });
  } catch (e) {
    if (e instanceof DemoError) throw new HttpErrorResponse({ status: e.status, error: e.error, url: request.url });
    throw e;
  }
}

/** A detecção acústica roda no navegador na demonstração, com as mesmas faixas do serviço em Python. */
async function analyze(request: HttpRequest<unknown>): Promise<HttpEvent<unknown>> {
  const [{ parseWav }, { detectBands }] = await Promise.all([import('../core/audio'), import('./acoustic-bands')]);
  const file = (request.body as FormData).get('file') as File;
  try {
    const result = detectBands(parseWav(await file.arrayBuffer()), file.name);
    return new HttpResponse({ status: 200, body: result, url: request.url });
  } catch (e) {
    throw new HttpErrorResponse({
      status: 400,
      error: { detail: e instanceof Error ? e.message : 'Não foi possível analisar o arquivo.' },
      url: request.url,
    });
  }
}

/**
 * Na demonstração online, responde às chamadas da API no próprio navegador.
 * Sem conexão, falha como a API real falharia, para o modo offline de campo poder ser testado.
 */
export const demoInterceptor: HttpInterceptorFn = (request, next): Observable<HttpEvent<unknown>> => {
  if (!DEMO_MODE || !request.url.includes(PREFIX)) return next(request);
  if (!navigator.onLine) {
    return throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Sem conexão', url: request.url }));
  }
  return defer(() => from(respond(request))).pipe(
    // Uma pequena espera, como numa rede de verdade, para os estados de carregamento aparecerem.
    delay(120),
  );
};
