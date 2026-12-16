# Fontes de dados

O Ocean Eye separa três tipos de dado e mostra a origem de cada um na interface.

| Tipo | O que é | Como aparece na tela |
| --- | --- | --- |
| **Real** | Registro vindo de uma base científica pública | Selo `OBIS` ou `NOAA`, com data da observação e conjunto de dados |
| **Registrado em campo** | Observação lançada por uma equipe numa expedição do sistema | Selo `Expedição` com nome da missão |
| **Simulado** | Telemetria gerada para demonstrar o fluxo dos sensores | Selo `Simulado`, sempre visível |

## OBIS — Ocean Biodiversity Information System

- O que usamos: registros de ocorrência de espécies (`/v3/occurrence`).
- Documentação: <https://manual.obis.org/access> e <https://api.obis.org>.
- Licença: cada conjunto de dados tem a sua (em geral CC0, CC-BY ou CC-BY-NC). O Ocean Eye guarda o nome do conjunto e o identificador do registro para permitir a citação.
- Recorte: a ingestão padrão busca registros na costa brasileira (polígono de 55°W a 25°W e 35°S a 6°N), mas a área é configurável.

> **Registro de ocorrência não é localização em tempo real.** Um ponto no mapa diz que o animal foi registrado ali naquela data. A interface mostra sempre a data da observação e nunca apresenta registro histórico como posição atual.

## NOAA ERDDAP — temperatura da superfície do mar

- O que usamos: temperatura da superfície do mar diária do NOAA Coral Reef Watch (CoralTemp, conjunto `noaacrwsstDaily`, resolução de 0,05°) no ponto de cada estação de monitoramento.
- Servidor: <https://coastwatch.noaa.gov/erddap>.
- Licença: dados do governo dos EUA, domínio público.
- Quando o servidor não responde, a API devolve a última leitura guardada e marca o valor como desatualizado.

## NOAA — monitoramento acústico passivo

- Catálogo: <https://www.ncei.noaa.gov/maps/passive-acoustic-data/>.
- O módulo acústico aceita gravações `.wav`. Os arquivos de exemplo do repositório são **sintéticos** (gerados por `data-science/acoustic-monitoring/generate_samples.py`) para não redistribuir gravações de terceiros. Para testar com áudio real, baixe uma gravação do catálogo da NCEI.

## Catálogo de espécies

- Nomes científicos e AphiaID seguem o WoRMS (<https://www.marinespecies.org>).
- O status de conservação vem da Lista Vermelha da IUCN (avaliação global). O status muda com o tempo: cada ficha indica o ano da avaliação usada.

## Telemetria simulada

Salinidade, turbidez e oxigênio dissolvido das estações são simulados por um modelo simples (ciclo diário + ruído). Eles existem para demonstrar alertas e gráficos e estão marcados como `Simulado` na API (`"origin": "simulated"`) e na tela.

## iNaturalist — fotos das espécies

- O que usamos: uma foto por espécie, escolhida entre as fotos de destaque do táxon na API v1 (`/v1/taxa`).
- Licença: só entram fotos CC BY, CC BY-SA ou CC BY-NC. Fotos sem licença aberta ou com "todos os direitos reservados" ficam de fora.
- Crédito: cada foto mostra o autor, a licença e um link para a página original no iNaturalist, como pedem essas licenças. A lista fica em `frontend/src/app/core/photos.ts`, e um teste garante que nenhuma entrada fique sem autor ou licença.
- As imagens não são copiadas para o repositório: a interface carrega cada uma direto do servidor de dados abertos do iNaturalist.
