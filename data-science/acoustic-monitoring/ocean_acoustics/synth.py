"""Sinais sintéticos para testes e demonstração.

Não são gravações reais: imitam a forma geral de cada tipo de som para que o
pipeline possa ser testado sem redistribuir áudio de terceiros.
"""

from __future__ import annotations

import io

import numpy as np
from scipy.io import wavfile


def ocean_noise(seconds: float, rate: int, level: float = 0.02, seed: int = 7) -> np.ndarray:
    """Ruído rosa aproximado (mais energia nos graves), como o fundo do mar."""
    rng = np.random.default_rng(seed)
    white = rng.standard_normal(int(seconds * rate))
    spectrum = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(white.size, 1 / rate)
    spectrum[1:] /= np.sqrt(freqs[1:])
    pink = np.fft.irfft(spectrum, n=white.size)
    return (pink / np.abs(pink).max() * level).astype(np.float32)


def _mix(audio: np.ndarray, part: np.ndarray, at: int) -> None:
    """Soma um trecho ao áudio a partir de 'at', cortando o que passar do fim."""
    if at >= audio.size:
        return
    n = min(part.size, audio.size - at)
    audio[at:at + n] += part[:n]


def _envelope(n: int, rate: int, fade_s: float = 0.05) -> np.ndarray:
    fade = min(int(fade_s * rate), n // 2)
    env = np.ones(n, dtype=np.float32)
    env[:fade] = np.linspace(0, 1, fade)
    env[n - fade:] = np.linspace(1, 0, fade)
    return env


def humpback_song(seconds: float = 6.0, rate: int = 16_000) -> np.ndarray:
    """Unidades tonais com modulação lenta e harmônicos, entre 250 e 900 Hz."""
    audio = ocean_noise(seconds, rate)
    t_unit = np.arange(int(1.2 * rate)) / rate
    for start, base in ((0.6, 300.0), (2.4, 520.0), (4.2, 380.0)):
        freq = base + 120 * np.sin(2 * np.pi * 0.6 * t_unit)
        phase = 2 * np.pi * np.cumsum(freq) / rate
        unit = (np.sin(phase) + 0.4 * np.sin(2 * phase)) * _envelope(t_unit.size, rate) * 0.5
        _mix(audio, unit, int(start * rate))
    return audio


def dolphin_whistles(seconds: float = 4.0, rate: int = 48_000) -> np.ndarray:
    """Assobios com varredura ascendente entre 7 e 14 kHz."""
    audio = ocean_noise(seconds, rate)
    t = np.arange(int(0.5 * rate)) / rate
    for start in (0.5, 1.6, 2.7):
        freq = 7_000 + 7_000 * (t / t[-1]) ** 1.5
        phase = 2 * np.pi * np.cumsum(freq) / rate
        whistle = np.sin(phase) * _envelope(t.size, rate, 0.02) * 0.35
        _mix(audio, whistle, int(start * rate))
    return audio


def fin_whale_pulses(seconds: float = 12.0, rate: int = 2_000) -> np.ndarray:
    """Pulsos descendentes de ~1 s entre 30 e 20 Hz."""
    audio = ocean_noise(seconds, rate, level=0.01)
    t = np.arange(int(1.0 * rate)) / rate
    for start in (1.0, 5.0, 9.0):
        freq = 30 - 10 * (t / t[-1])
        phase = 2 * np.pi * np.cumsum(freq) / rate
        pulse = np.sin(phase) * _envelope(t.size, rate, 0.1) * 0.6
        _mix(audio, pulse, int(start * rate))
    return audio


def to_wav_bytes(audio: np.ndarray, rate: int) -> bytes:
    pcm = (np.clip(audio, -1, 1) * 32767).astype(np.int16)
    buffer = io.BytesIO()
    wavfile.write(buffer, rate, pcm)
    return buffer.getvalue()
