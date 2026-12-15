# Arquitetura

```mermaid
flowchart LR
    subgraph Fontes públicas
        OBIS[(OBIS API)]
        ERDDAP[(NOAA ERDDAP)]
    end

    subgraph Ocean Eye
        WEB[Frontend Angular<br/>mapa, painéis, upload]
        API[API ASP.NET Core<br/>REST /api/v1]
        DB[(PostgreSQL + PostGIS)]
        AC[Serviço acústico<br/>Python / FastAPI]
    end

    WEB -->|HTTP JSON| API
    API -->|ingestão de ocorrências| OBIS
    API -->|temperatura do mar| ERDDAP
    API -->|consultas espaciais| DB
    API -->|envia .wav| AC
    AC -->|espectrograma + detecções| API
```

## Componentes

| Componente | Pasta | Responsabilidade |
| --- | --- | --- |
| Frontend | `frontend/` | Interface do centro de operações: mapa de biodiversidade, catálogo, oceanografia, expedições, acústica e alertas |
| API | `backend/` | Regras de negócio, integração com OBIS e ERDDAP, persistência e cálculo de indicadores |
| Banco | PostgreSQL 16 + PostGIS 3.4 | Ocorrências e observações como `geometry(Point, 4326)`, com índice GiST |
| Serviço acústico | `data-science/acoustic-monitoring/` | Espectrograma e detecção experimental por faixa de frequência |
| Infraestrutura | `docker-compose.yml`, `infrastructure/` | Sobe tudo com um comando |

## Decisões

**PostGIS para as consultas espaciais.** O filtro por área do mapa (bounding box) vira `ST_Intersects` com índice GiST, em vez de filtrar latitude e longitude em memória. Com milhões de registros do OBIS é isso que mantém o mapa rápido.

**Ingestão sob demanda, com deduplicação.** A API busca no OBIS por espécie e área e grava cada registro pelo identificador do OBIS. Rodar a ingestão de novo não duplica dados.

**Origem do dado é parte do modelo.** Toda ocorrência carrega `source` (`obis` ou `expedition`) e toda leitura de sensor carrega `origin` (`measured` ou `simulated`). A interface usa esses campos para mostrar selos, e não o contrário.

**Python só onde ele é a melhor ferramenta.** O processamento de sinal (FFT, espectrograma) fica num serviço Python separado. A API em C# conversa com ele por HTTP, então cada parte pode ser trocada sem mexer na outra.

**Modo sem banco para desenvolvimento.** Com `Storage__Provider=InMemory` a API sobe sem PostgreSQL, com os mesmos endpoints. Serve para rodar o frontend rapidamente e para os testes de integração da API.

## Modelo de dados

```mermaid
erDiagram
    SPECIES ||--o{ OCCURRENCE : "tem registros"
    EXPEDITION ||--o{ OBSERVATION : "registra"
    SPECIES ||--o{ OBSERVATION : "observada em"
    VESSEL ||--o{ EXPEDITION : "embarca"
    STATION ||--o{ SENSOR_READING : "mede"

    SPECIES {
        int id
        string scientific_name
        int aphia_id
        string common_name
        string group
        string iucn_status
    }
    OCCURRENCE {
        uuid id
        string external_id
        point location
        date event_date
        float depth_m
        string dataset_name
        string source
    }
    EXPEDITION {
        int id
        string name
        string status
        date start_date
        date end_date
        polygon area
    }
    OBSERVATION {
        int id
        point location
        datetime observed_at
        int individuals
        string behavior
    }
    STATION {
        int id
        string name
        point location
    }
    SENSOR_READING {
        datetime timestamp
        string metric
        float value
        string origin
    }
```
