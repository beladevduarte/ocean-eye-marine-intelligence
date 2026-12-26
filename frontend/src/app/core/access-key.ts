import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { tap } from 'rxjs';

const STORAGE_KEY = 'ocean-eye.api-key';

/**
 * Chave que a API pede para gravar, quando está configurada no servidor. Fica no aparelho porque a
 * fila offline pode levar dias para subir, com o app fechado e aberto várias vezes no caminho.
 */
@Injectable({ providedIn: 'root' })
export class AccessKey {
  readonly value = signal(localStorage.getItem(STORAGE_KEY) ?? '');
  /** A API recusou a última gravação por falta de chave ou por chave errada. */
  readonly required = signal(false);

  save(key: string): void {
    const clean = key.trim();
    if (clean) localStorage.setItem(STORAGE_KEY, clean);
    else localStorage.removeItem(STORAGE_KEY);
    this.value.set(clean);
    this.required.set(false);
  }
}

/** Envia a chave só nas gravações da nossa API: leituras são abertas e não precisam dela. */
export const accessKeyInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.method === 'GET' || !request.url.startsWith('/api/')) return next(request);
  const access = inject(AccessKey);
  const key = access.value();
  return next(key ? request.clone({ setHeaders: { 'X-Api-Key': key } }) : request).pipe(
    tap({
      error: (e: unknown) => {
        if (e instanceof HttpErrorResponse && e.status === 401) access.required.set(true);
      },
    }),
  );
};
