"""Serviço HTTP de análise acústica, chamado pela API do Ocean Eye."""

from __future__ import annotations

from fastapi import FastAPI, File, HTTPException, UploadFile

from .analysis import BANDS, AudioError, analyze

MAX_BYTES = 25 * 1024 * 1024

app = FastAPI(
    title="Ocean Eye · Acoustic Monitoring",
    version="1.0.0",
    description="Espectrograma e detecção experimental de vocalizações marinhas em arquivos WAV.",
)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/bands")
def bands() -> list[dict]:
    return [
        {"key": b.key, "label": b.label, "lowHz": b.low_hz, "highHz": b.high_hz, "description": b.description}
        for b in BANDS
    ]


@app.post("/analyze")
async def analyze_file(file: UploadFile = File(...)) -> dict:
    raw = await file.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Arquivo maior que 25 MB.")

    try:
        result = analyze(raw)
    except AudioError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    data = result.to_dict()
    data["fileName"] = file.filename
    data["experimental"] = True
    return data
