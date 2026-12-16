"""Espectrograma e detecção experimental de sons de animais marinhos.

A detecção é deliberadamente simples: mede a energia em faixas de frequência
conhecidas de cada grupo e marca os trechos em que ela fica bem acima do ruído
de fundo da própria gravação. Não é um classificador treinado, e o resultado
é sempre apresentado como experimental.
"""

from __future__ import annotations

import io
from dataclasses import asdict, dataclass

import numpy as np
from scipy import signal
from scipy.io import wavfile

MAX_SECONDS = 120
SPECTROGRAM_COLUMNS = 240
SPECTROGRAM_ROWS = 128


@dataclass(frozen=True)
class Band:
    key: str
    label: str
    low_hz: float
    high_hz: float
    min_duration_s: float
    description: str


BANDS: tuple[Band, ...] = (
    Band("fin-blue", "Pulsos de baixa frequência (baleia-fin ou azul)", 15, 45, 0.5,
         "Pulsos graves e longos, típicos das grandes baleias de barbatana."),
    Band("humpback", "Canto de baleia-jubarte", 100, 2_000, 0.4,
         "Unidades tonais moduladas que se repetem em frases."),
    Band("dolphin-whistle", "Assobio de golfinho", 5_000, 20_000, 0.15,
         "Assobios tonais com varredura de frequência, usados na comunicação."),
)


@dataclass
class Detection:
    band: str
    label: str
    start_s: float
    end_s: float
    peak_hz: float
    snr_db: float
    confidence: float


@dataclass
class Analysis:
    sample_rate: int
    duration_s: float
    channels: int
    times: list[float]
    freqs: list[float]
    db: list[list[float]]
    db_min: float
    db_max: float
    detections: list[Detection]
    band_energy_db: dict[str, float]
    notes: list[str]

    def to_dict(self) -> dict:
        data = asdict(self)
        data["detections"] = [asdict(d) for d in self.detections]
        return data


class AudioError(ValueError):
    """Arquivo que não é um WAV utilizável."""


def read_wav(raw: bytes) -> tuple[int, np.ndarray, int]:
    """Lê um WAV, converte para mono float32 em [-1, 1] e corta em MAX_SECONDS."""
    try:
        rate, data = wavfile.read(io.BytesIO(raw))
    except Exception as exc:  # scipy lança tipos variados para arquivos inválidos
        raise AudioError("O arquivo não é um WAV válido.") from exc

    if rate < 1_000:
        raise AudioError("Taxa de amostragem baixa demais.")

    channels = 1 if data.ndim == 1 else data.shape[1]

    # Normaliza antes de misturar os canais: depois da média o tipo inteiro se perde.
    if np.issubdtype(data.dtype, np.integer):
        data = data.astype(np.float32) / np.iinfo(data.dtype).max
    else:
        data = data.astype(np.float32)

    if data.ndim > 1:
        data = data.mean(axis=1)

    data = data[: rate * MAX_SECONDS]
    if data.size < rate // 4:
        raise AudioError("A gravação precisa ter pelo menos 0,25 segundo.")

    return rate, data, channels


def _downsample(matrix: np.ndarray, rows: int, cols: int) -> np.ndarray:
    """Reduz o espectrograma pela média em blocos, para caber num gráfico."""
    r_edges = np.linspace(0, matrix.shape[0], min(rows, matrix.shape[0]) + 1).astype(int)
    c_edges = np.linspace(0, matrix.shape[1], min(cols, matrix.shape[1]) + 1).astype(int)
    out = np.empty((len(r_edges) - 1, len(c_edges) - 1), dtype=np.float32)
    for i in range(len(r_edges) - 1):
        block = matrix[r_edges[i]:max(r_edges[i + 1], r_edges[i] + 1)]
        for j in range(len(c_edges) - 1):
            out[i, j] = block[:, c_edges[j]:max(c_edges[j + 1], c_edges[j] + 1)].mean()
    return out


def _segments(mask: np.ndarray) -> list[tuple[int, int]]:
    """Índices [início, fim) de cada trecho contínuo de True."""
    padded = np.concatenate(([False], mask, [False]))
    changes = np.flatnonzero(np.diff(padded.astype(int)))
    return list(zip(changes[0::2], changes[1::2]))


def analyze(raw: bytes, threshold_db: float = 10.0) -> Analysis:
    rate, audio, channels = read_wav(raw)
    nyquist = rate / 2
    notes: list[str] = []

    nperseg = int(2 ** np.ceil(np.log2(rate * 0.05)))  # janela de ~50 ms
    freqs, times, power = signal.spectrogram(
        audio, fs=rate, window="hann", nperseg=nperseg, noverlap=nperseg // 2, scaling="spectrum"
    )
    db = 10 * np.log10(power + 1e-12)
    frame_s = float(times[1] - times[0]) if times.size > 1 else nperseg / rate

    detections: list[Detection] = []
    band_energy: dict[str, float] = {}

    for band in BANDS:
        if band.low_hz >= nyquist:
            notes.append(f"{band.label}: a taxa de {rate} Hz não alcança {band.low_hz:.0f} Hz.")
            continue

        rows = (freqs >= band.low_hz) & (freqs <= min(band.high_hz, nyquist))
        if not rows.any():
            continue

        # Energia da faixa ao longo do tempo comparada com o ruído de fundo dela mesma. O piso é o
        # percentil 20, e não a mediana: num canto longo, o som ocupa mais da metade da gravação.
        energy = db[rows].max(axis=0)
        floor = np.percentile(energy, 20)
        snr = energy - floor
        band_energy[band.key] = round(float(np.mean(energy)), 2)

        for start, end in _segments(snr > threshold_db):
            duration = (end - start) * frame_s
            if duration < band.min_duration_s:
                continue
            peak_snr = float(snr[start:end].max())
            segment = db[rows][:, start:end]
            peak_hz = float(freqs[rows][np.unravel_index(segment.argmax(), segment.shape)[0]])
            detections.append(Detection(
                band=band.key,
                label=band.label,
                start_s=round(float(times[start] - frame_s / 2), 2),
                end_s=round(float(times[end - 1] + frame_s / 2), 2),
                peak_hz=round(peak_hz, 1),
                snr_db=round(peak_snr, 1),
                confidence=round(float(np.clip((peak_snr - threshold_db) / 20 + 0.5, 0, 0.95)), 2),
            ))

    reduced = _downsample(db, SPECTROGRAM_ROWS, SPECTROGRAM_COLUMNS)
    row_freqs = _downsample(freqs[:, None], SPECTROGRAM_ROWS, 1)[:, 0]
    col_times = _downsample(times[None, :], 1, SPECTROGRAM_COLUMNS)[0]

    return Analysis(
        sample_rate=int(rate),
        duration_s=round(audio.size / rate, 2),
        channels=channels,
        times=[round(float(t), 3) for t in col_times],
        freqs=[round(float(f), 1) for f in row_freqs],
        db=[[round(float(v), 1) for v in row] for row in reduced],
        db_min=round(float(np.percentile(reduced, 5)), 1),
        db_max=round(float(reduced.max()), 1),
        detections=sorted(detections, key=lambda d: d.start_s),
        band_energy_db=band_energy,
        notes=notes,
    )
