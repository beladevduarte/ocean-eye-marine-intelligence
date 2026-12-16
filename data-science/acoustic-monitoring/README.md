# Monitoramento acústico

Serviço Python (FastAPI) que recebe uma gravação `.wav`, calcula o espectrograma e procura trechos com energia muito acima do ruído em faixas de frequência típicas de animais marinhos.

| Faixa | Frequência | O que costuma ser |
| --- | --- | --- |
| `fin-blue` | 15–45 Hz | Pulsos de baleia-fin e baleia-azul |
| `humpback` | 100–2.000 Hz | Canto de baleia-jubarte |
| `dolphin-whistle` | 5–20 kHz | Assobios de golfinho |

**É uma detecção experimental**, por limiar de relação sinal-ruído em cada faixa. Ela não identifica a espécie: um barco pode disparar a faixa da jubarte. O próximo passo natural é um classificador treinado com gravações rotuladas (veja "Funcionalidades futuras" no README principal).

## Rodando

```bash
cd data-science/acoustic-monitoring
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn ocean_acoustics.api:app --port 8000
```

- `POST /analyze` com o campo `file` (multipart) devolve espectrograma reduzido, detecções e observações.
- `GET /bands` lista as faixas.
- Documentação interativa em `http://localhost:8000/docs`.

## Testes

```bash
python -m pytest
```

Os testes usam sinais **sintéticos** (`ocean_acoustics/synth.py`): canto modulado entre 250 e 900 Hz, assobios entre 7 e 14 kHz e pulsos de 30 a 20 Hz sobre ruído rosa. Para gerar os mesmos arquivos em `samples/`:

```bash
python generate_samples.py
```

Para testar com gravações reais, baixe um arquivo do [catálogo de acústica passiva da NOAA/NCEI](https://www.ncei.noaa.gov/maps/passive-acoustic-data/).
