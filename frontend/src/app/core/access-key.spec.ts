import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AccessKey, accessKeyInterceptor } from './access-key';

describe('chave de acesso', () => {
  let http: HttpClient;
  let server: HttpTestingController;
  let access: AccessKey;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([accessKeyInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
    access = TestBed.inject(AccessKey);
  });

  it('vai só nas gravações da nossa API', () => {
    access.save(' segredo ');
    http.get('/api/v1/expeditions').subscribe();
    http.post('https://outro.example/api/', {}).subscribe();
    http.post('/api/v1/expeditions', {}).subscribe();

    expect(server.expectOne({ method: 'GET' }).request.headers.has('X-Api-Key')).toBe(false);
    expect(server.expectOne('https://outro.example/api/').request.headers.has('X-Api-Key')).toBe(false);
    expect(server.expectOne({ method: 'POST', url: '/api/v1/expeditions' }).request.headers.get('X-Api-Key')).toBe('segredo');
  });

  it('avisa quando a API recusa e para de avisar quando a chave é informada', () => {
    http.post('/api/v1/expeditions', {}).subscribe({ error: () => undefined });
    server.expectOne('/api/v1/expeditions').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(access.required()).toBe(true);

    access.save('segredo');
    expect(access.required()).toBe(false);
  });
});
