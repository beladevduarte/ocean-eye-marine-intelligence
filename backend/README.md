# Ocean Eye API

API REST em ASP.NET Core (.NET 10) com PostgreSQL + PostGIS.

## Rodando

Com Docker (na raiz do repositório):

```bash
docker compose up api db
```

Sem banco, para desenvolver o frontend rapidamente:

```bash
cd backend/src/OceanEye.Api
Storage__Provider=InMemory dotnet run
```

A API sobe em `http://localhost:5100`, a documentação interativa fica em `/docs` e o contrato OpenAPI em `/openapi/v1.json`.

Na primeira execução, a API busca no OBIS até 500 registros por espécie na costa brasileira (em segundo plano). Para desligar: `Obis__IngestOnStartup=false`.

## Endpoints

| Método | Rota | O que faz |
| --- | --- | --- |
| GET | `/api/v1/species` | Catálogo. Filtros: `group`, `q`, `threatenedOnly` |
| GET | `/api/v1/species/{id}` | Ficha com estatísticas dos registros e principais conjuntos de dados |
| GET | `/api/v1/occurrences` | Registros para o mapa. Filtros: `speciesId`, `group`, `bbox`, `fromYear`, `toYear`, `source`, `limit` |
| GET | `/api/v1/insights/summary` | Números gerais do painel |
| GET | `/api/v1/insights/hotspots` | Células com mais registros (`cellSize` em graus, `top`) |
| GET | `/api/v1/insights/trends` | Registros por ano |
| POST | `/api/v1/ingestion/obis` | Busca no OBIS e grava os registros novos (idempotente) |
| GET | `/api/v1/ingestion/runs` | Últimas execuções de ingestão |

## Testes

```bash
dotnet test backend/OceanEye.slnx
```

Os testes de API sobem a aplicação inteira com banco em memória e um OBIS falso, então rodam sem rede e sem Docker.

## Migrações

```bash
dotnet ef migrations add NomeDaMigracao -p backend/src/OceanEye.Api -o Data/Migrations
```

A API aplica as migrações pendentes ao iniciar.
