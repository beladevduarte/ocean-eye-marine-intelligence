# Ocean Eye — Marine Intelligence & Wildlife Monitoring

Plataforma de monitoramento oceânico para equipes de pesquisa: mapa de biodiversidade com registros científicos reais, catálogo de espécies com fotos, temperatura do mar por satélite, diário de expedições, análise acústica de gravações de hidrofone e alertas.

> *A marine monitoring platform for research teams: real biodiversity records from OBIS, sea surface temperature from NOAA satellites, species photos from iNaturalist, expedition logging, in-browser spectrograms with experimental frequency-band detection, and monitoring alerts.*

**Demonstração online:** [beladevduarte.github.io/ocean-eye-marine-intelligence](https://beladevduarte.github.io/ocean-eye-marine-intelligence/). Abre no navegador, sem instalar nada, com os dados reais guardados num retrato recente.

![Painel: superfície do mar com os módulos boiando na linha d'água](docs/screenshots/painel.png)

## O problema

Uma equipe de pesquisa embarcada precisa responder, no mesmo lugar e com pouca conexão:

- Quais espécies já foram registradas nesta região, quando e a que profundidade?
- Como está o mar agora nos pontos que estamos acompanhando?
- O que a equipe já observou nesta missão, e com qual equipamento?
- O hidrofone captou algo na faixa de canto de baleia ou de assobio de golfinho?
- Onde estão as maiores concentrações de registros e como isso mudou ao longo dos anos?

Hoje essas respostas ficam espalhadas entre portais científicos, planilhas e cadernos de campo. O Ocean Eye junta tudo numa interface só, e sempre diz de onde veio cada número.

## Módulos

| Módulo | O que faz | Dados |
| --- | --- | --- |
| Mapa de biodiversidade | Ocorrências por grupo, espécie e período; camada de concentração em células de 0,5°; busca pela área visível | Reais (OBIS) e de expedição |
| Catálogo de espécies | 17 espécies da costa brasileira com foto, status IUCN, profundidade registrada e mapa próprio | Reais (OBIS, WoRMS, IUCN, iNaturalist) |
| Oceanografia | Temperatura da superfície do mar dos últimos 30 dias em seis estações, com anomalia e telemetria | Temperatura real (NOAA); salinidade, oxigênio e turbidez simulados |
| Expedições | Missões, embarcações e diário de avistamentos, que também entram no mapa. Funciona sem internet e sincroniza quando o sinal volta | Demonstração, marcadas como tal |
| Acústica | Espectrograma calculado no navegador e detecção por faixa de frequência num serviço Python | Gravações enviadas por quem usa; exemplos sintéticos |
| Alertas | Aquecimento acima do limiar de branqueamento, leituras simuladas fora da faixa, espécies ameaçadas registradas recentemente | Derivados dos anteriores |

### A interface

O painel é um corte transversal do mar. A primeira tela mostra o céu e a linha d'água, com os módulos boiando como atalhos. Rolar a página é descer: cada seção fica numa profundidade (alertas a 10 m, números a 40 m, sonar das áreas com mais registros a 120 m, até as espécies ameaçadas a 1.000 m) e a luz, a régua lateral e os animais do fundo acompanham a descida. Cada módulo também tem a sua profundidade, e a régua à esquerda serve de atalho entre eles.

O fundo é desenhado em canvas: a superfície da água reage ao cursor, o cardume foge do mouse, um clique solta bolhas e, nas zonas escuras, aparecem águas-vivas e bioluminescência. Com `prefers-reduced-motion` ativo o fundo fica parado.

Outras interações:

- **Sonar de busca (`Ctrl K`):** uma caixa de busca rápida que acha qualquer espécie (pelo nome popular ou científico, sem se preocupar com acento) ou módulo, com foto, e abre com `Enter`.
- **Diário de mergulho:** na ficha de cada espécie, o botão "Avistei" guarda o animal num diário pessoal. A barra do topo mostra quantos já foram marcados e leva ao catálogo filtrado. Fica só no navegador, sem conta e sem enviar nada ao servidor.
- **Troca de tela como descida:** ao ir para um módulo mais fundo, a tela atual sobe e some e a próxima chega de baixo; ao voltar para o raso, o movimento se inverte. Desligado para quem pede menos movimento no sistema.
- **Quem é?** No catálogo, um jogo mostra a foto de uma espécie bem de perto e desfocada; ao responder, a foto se abre inteira com o crédito. Conta acertos e sequência, e aceita as teclas 1 a 4.
- **Lanterna nos cards:** um facho de luz segue o cursor sobre cada espécie, e a foto acompanha o movimento.
- **Ordenação** por número de registros, nome ou grau de ameaça.
- **Foto ampliada** na ficha da espécie, com autor e licença.
- **Onda ao clicar** em botões, filtros e cards.
- **Atalhos de teclado:** `Ctrl K` abre o sonar, 1 a 6 levam aos módulos, `/` vai para a busca, `?` mostra todos os atalhos e `Esc` fecha janelas.

| | |
| --- | --- |
| ![Descendo pelo painel: gráfico por ano e grupos](docs/screenshots/painel-sonar.png) | ![Fundo do painel: espécies ameaçadas a 1.000 m](docs/screenshots/painel-fundo.png) |
| ![Catálogo de espécies com fotos](docs/screenshots/especies.png) | ![Ficha da baleia-jubarte](docs/screenshots/especie.png) |
| ![Mapa de biodiversidade](docs/screenshots/mapa.png) | ![Espectrograma de um canto sintético de jubarte](docs/screenshots/acustica.png) |
| ![Central de expedições](docs/screenshots/expedicoes.png) | ![Oceanografia por estação](docs/screenshots/oceanografia.png) |

## Modo offline em campo

Quem registra avistamentos está num barco, quase sempre sem internet. Por isso o registro de expedição funciona sem conexão:

1. **Grava primeiro no aparelho.** Cada avistamento (espécie, posição, data e hora, indivíduos, comportamento, equipamento usado, observador e notas) vai para o IndexedDB do navegador antes de qualquer envio. Com sinal, sobe na hora; sem sinal, fica na fila da missão, marcado como "Aguardando sinal" no diário e com um ponto vazado no trajeto.
2. **Envia sozinho quando o sinal volta.** A fila é enviada na ordem em que os registros foram feitos: quando o navegador avisa que a conexão voltou, a cada 20 segundos enquanto houver pendências e sempre que o app abre. A barra do topo mostra "Sem sinal" e quantos registros estão na fila.
3. **Nunca duplica.** Cada registro leva um `clientId` gerado no aparelho. Se o sinal cair no meio do envio e o mesmo registro chegar duas vezes, a API devolve o que já tinha gravado (`200` em vez de `201`). Um índice único no banco garante isso mesmo com dois envios simultâneos.
4. **Não insiste no que o servidor recusa.** Sem resposta, tempo esgotado ou erro do servidor: tenta de novo depois. Erro de validação ou missão inexistente: o registro sai da frente da fila, mostra o motivo e espera alguém escolher "Tentar de novo" ou "Descartar". O formulário já confere no aparelho o que a API recusaria, para isso quase não acontecer.
5. **Missão encerrada em terra.** Se a missão for encerrada enquanto o barco ainda está sem sinal, a API continua aceitando o que foi registrado em campo entre o início e o fim dela.
6. **O app abre sem internet.** No build de produção, um service worker guarda o app, as fontes, os blocos do mapa já vistos e as fotos das espécies. As telas de expedição guardam a última resposta da API e abrem com ela quando não há conexão.
7. **GPS do aparelho.** O botão "Usar GPS do aparelho" preenche a posição pelos satélites, sem precisar de rede, e mostra a precisão.

Isso foi testado de ponta a ponta: com a API inacessível, o avistamento ficou na fila e sobreviveu a recarregar a página; quando a API voltou, subiu sozinho em menos de 10 segundos e foi gravado uma vez só. Com o servidor e a API desligados, o app abriu pelo service worker com as missões e o diário guardados.

## Arquitetura

```mermaid
flowchart LR
    subgraph Fontes públicas
        OBIS[(OBIS)]
        ERDDAP[(NOAA ERDDAP)]
    end

    subgraph Ocean Eye
        WEB[Angular<br/>nginx]
        API[ASP.NET Core<br/>/api/v1]
        DB[(PostgreSQL + PostGIS)]
        AC[Serviço acústico<br/>FastAPI]
    end

    WEB -->|/api| API
    API -->|ocorrências| OBIS
    API -->|temperatura do mar| ERDDAP
    API -->|consultas espaciais| DB
    API -->|.wav| AC
```

Decisões, modelo de dados e fluxo de ingestão estão em [docs/architecture](docs/architecture/README.md).

## Tecnologias

| Camada | Tecnologia |
| --- | --- |
| Frontend | Angular 22 (zoneless, signals), Leaflet com batimetria Esri Ocean, canvas 2D, Vitest |
| API | C# / ASP.NET Core 10 (Minimal APIs), EF Core 10 + Npgsql + NetTopologySuite, Scalar para a documentação, Http.Resilience, xUnit |
| Banco | PostgreSQL 16 + PostGIS 3.4, pontos em `geometry(Point, 4326)` com índice GiST |
| Acústica | Python 3.12, FastAPI, NumPy, SciPy, pytest |
| Infraestrutura | Docker Compose, nginx, GitHub Actions (um workflow por parte, mais o build completo do compose) |

## Fontes de dados e licenças

| Fonte | Uso | Licença |
| --- | --- | --- |
| [OBIS](https://obis.org) | Registros de ocorrência | Cada conjunto de dados tem a sua (CC0, CC BY ou CC BY-NC); o nome do conjunto fica guardado em cada registro |
| [NOAA Coral Reef Watch](https://coralreefwatch.noaa.gov) via [ERDDAP](https://coastwatch.noaa.gov/erddap) | Temperatura diária da superfície do mar (CoralTemp, 0,05°) | Domínio público (governo dos EUA) |
| [iNaturalist](https://www.inaturalist.org) | Fotos das espécies | Só fotos CC BY, CC BY-SA ou CC BY-NC; autor, licença e link aparecem em cada foto |
| [WoRMS](https://www.marinespecies.org) | Nomes científicos e AphiaID | CC BY 4.0 |
| [Lista Vermelha da IUCN](https://www.iucnredlist.org) | Status de conservação (avaliação global) | Citação da avaliação |

A interface separa três tipos de dado e mostra a origem de cada um: **real** (selo `OBIS` ou `NOAA`), **registrado em campo** (selo `Expedição`) e **simulado** (selo `Simulado`, sempre visível). Um ponto no mapa é um registro histórico, não a posição atual do animal. Detalhes em [docs/data-sources](docs/data-sources/README.md).

O retrato da demonstração online (`frontend/src/demo-data/snapshot.json`) redistribui esses registros do OBIS com o nome do conjunto de dados e da instituição de cada um, como pedem as licenças CC BY. O projeto não tem uso comercial, o que atende também os conjuntos CC BY-NC.

## Como rodar

### Tudo com Docker

```bash
docker compose up --build
```

| Endereço | O que é |
| --- | --- |
| <http://localhost:8080> | Interface |
| <http://localhost:5100/docs> | Documentação da API (Scalar) |
| <http://localhost:5100/health> | Saúde da API |

Na primeira subida a API busca os registros no OBIS para as 17 espécies do catálogo. Leva cerca de um minuto; o andamento aparece em `GET /api/v1/ingestion/runs`.

### Desenvolvimento sem Docker

Requisitos: .NET SDK 10, Node 24 e, para a acústica, Python 3.12.

```bash
# API sem banco, com os dados em memória
cd backend/src/OceanEye.Api
Storage__Provider=InMemory dotnet run --urls http://localhost:5100

# Interface (proxy de /api para a porta 5100)
cd frontend
npm install
npm start            # http://localhost:4200

# Serviço acústico (opcional)
cd data-science/acoustic-monitoring
pip install -r requirements.txt
uvicorn ocean_acoustics.api:app --port 8000
```

Sem o serviço acústico, a tela de acústica continua mostrando o espectrograma (calculado no navegador) e avisa que a detecção está fora do ar.

### Demonstração online (GitHub Pages)

A demonstração roda sem API e sem banco: o build `demo` troca a chamada à API por um backend que roda no próprio navegador (`frontend/src/app/demo`). Ele lê um retrato tirado da API de verdade, com os registros do OBIS e a temperatura da NOAA reais e a telemetria simulada marcada assim, e refaz filtros, mapa de calor, tendências e fichas com as mesmas regras do backend em C#. A detecção acústica usa as mesmas faixas de frequência do serviço em Python, calculada no navegador. As missões e os avistamentos criados lá ficam só no navegador de quem usa, e o modo offline funciona igual: sem conexão, os registros vão para a fila.

Para atualizar o retrato, com a API rodando e a ingestão do OBIS concluída:

```bash
cd frontend
node scripts/demo-snapshot.mjs http://localhost:5100
npx ng build --configuration production,demo
```

O workflow `demo` publica no GitHub Pages a cada mudança do front na `main`.

### Testes

```bash
cd backend && dotnet test
cd frontend && npm test
cd data-science/acoustic-monitoring && pytest
```

### Escrita na API

Criar missão, mudar o status, registrar avistamento e disparar a ingestão do OBIS ficam abertos em desenvolvimento. Com `Security__ApiKey` configurada, todas essas rotas exigem o cabeçalho `X-Api-Key`. A tela de expedições pede a chave quando a API a exige, guarda no aparelho e envia o que estava na fila.

A análise acústica atende duas gravações por vez, com mais quatro em espera; acima disso responde `429`. `/health` confere o banco e `/health/live`, só o processo.

## Estrutura

```
backend/                     API ASP.NET Core e testes
frontend/                    Angular
data-science/
  acoustic-monitoring/       serviço Python de análise acústica
docs/
  architecture/              decisões e modelo de dados
  data-sources/              fontes, licenças e o que é simulado
  screenshots/
docker-compose.yml
.github/workflows/           CI de cada parte e do compose
```

## Limitações

- **A detecção acústica é experimental.** Ela aponta energia nas faixas típicas de cada grupo (baleia-fin, jubarte, assobio de golfinho); não identifica espécie nem indivíduo. Os exemplos do repositório são sinais sintéticos.
- **Salinidade, oxigênio e turbidez são simulados** e estão marcados assim na API e na tela. Só a temperatura é medida.
- **As expedições de exemplo são de demonstração.** Elas existem para mostrar o fluxo e vêm marcadas como tal.
- **O recorte é a costa brasileira e 17 espécies.** A área e a lista são configuráveis, mas não foram testadas em escala global.
- **Status IUCN é da avaliação global**, não das listas nacionais (ICMBio), e muda com o tempo.
- **A API não tem autenticação de usuários.** Há apenas uma chave para as rotas de escrita.
- **O modo offline cobre o registro de expedições.** Criar missão e mudar o status dela ainda precisam de conexão, e os outros módulos abrem sem internet só com o que já estava guardado no aparelho.
- **O aparelho precisa ter aberto o app uma vez com internet** antes de sair para o mar, para o service worker e os dados da missão ficarem guardados. O service worker só existe no build de produção.
- **A fila mora no navegador daquele aparelho.** Apagar os dados do site antes de sincronizar perde os registros pendentes.
- **A chave de escrita é da equipe, não da pessoa.** Ela fica no armazenamento do navegador de cada aparelho, e trocá-la exige informar a nova em todos.

## Próximos passos

- Gravações reais do catálogo de acústica passiva da NOAA (NCEI) e um classificador treinado em vez das faixas de frequência.
- Boias reais (PNBoia / GOOS) no lugar da telemetria simulada.
- Status nacional do ICMBio ao lado do global.
- Contas por equipe e permissões por expedição.
- Ingestão agendada com atualização incremental do OBIS.

## Licença

Todos os direitos reservados. O código está público para leitura e avaliação; para reutilizar, peça autorização. Veja o arquivo [LICENSE](LICENSE). Os dados de terceiros seguem as licenças das fontes, descritas acima e em [docs/data-sources](docs/data-sources/README.md). As fotos pertencem aos autores indicados em cada imagem.
