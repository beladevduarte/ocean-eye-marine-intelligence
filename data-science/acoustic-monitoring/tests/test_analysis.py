import numpy as np
import pytest
from fastapi.testclient import TestClient

from ocean_acoustics.analysis import AudioError, analyze, read_wav
from ocean_acoustics.api import app
from ocean_acoustics.synth import (
    dolphin_whistles,
    fin_whale_pulses,
    humpback_song,
    ocean_noise,
    to_wav_bytes,
)


def bands_found(raw: bytes) -> set[str]:
    return {d.band for d in analyze(raw).detections}


def test_humpback_song_is_detected_in_its_band():
    result = analyze(to_wav_bytes(humpback_song(), 16_000))

    humpback = [d for d in result.detections if d.band == "humpback"]
    assert len(humpback) >= 2
    assert all(100 <= d.peak_hz <= 2_000 for d in humpback)
    assert "dolphin-whistle" not in {d.band for d in result.detections}


def test_dolphin_whistles_are_detected_at_high_sample_rate():
    found = bands_found(to_wav_bytes(dolphin_whistles(), 48_000))

    assert "dolphin-whistle" in found


def test_fin_whale_pulses_are_detected_in_low_band():
    found = bands_found(to_wav_bytes(fin_whale_pulses(), 2_000))

    assert "fin-blue" in found


def test_background_noise_alone_triggers_nothing():
    result = analyze(to_wav_bytes(ocean_noise(5, 16_000), 16_000))

    assert result.detections == []


def test_low_sample_rate_explains_which_bands_cannot_be_checked():
    result = analyze(to_wav_bytes(fin_whale_pulses(), 2_000))

    assert any("Assobio de golfinho" in note for note in result.notes)


def test_spectrogram_is_downsampled_for_the_chart():
    result = analyze(to_wav_bytes(humpback_song(seconds=10), 16_000))

    assert len(result.db) <= 128
    assert len(result.db[0]) <= 240
    assert len(result.freqs) == len(result.db)
    assert len(result.times) == len(result.db[0])
    assert result.db_min < result.db_max
    assert result.duration_s == pytest.approx(10, abs=0.01)


def test_stereo_is_mixed_to_mono():
    mono = humpback_song(seconds=2)
    stereo = np.stack([mono, mono], axis=1)
    rate, audio, channels = read_wav(to_wav_bytes(stereo, 16_000))

    assert channels == 2
    assert audio.ndim == 1
    assert rate == 16_000


@pytest.mark.parametrize("raw", [b"", b"not a wav file", to_wav_bytes(np.zeros(100, dtype=np.float32), 16_000)])
def test_invalid_audio_is_rejected(raw):
    with pytest.raises(AudioError):
        analyze(raw)


def test_http_endpoint_returns_analysis_and_validation_errors():
    client = TestClient(app)

    ok = client.post("/analyze", files={"file": ("canto.wav", to_wav_bytes(humpback_song(), 16_000), "audio/wav")})
    assert ok.status_code == 200
    body = ok.json()
    assert body["experimental"] is True
    assert body["fileName"] == "canto.wav"
    assert any(d["band"] == "humpback" for d in body["detections"])

    bad = client.post("/analyze", files={"file": ("x.wav", b"oops", "audio/wav")})
    assert bad.status_code == 422

    assert client.get("/health").json() == {"status": "ok"}
    assert len(client.get("/bands").json()) == 3


@pytest.mark.parametrize("make", [humpback_song, dolphin_whistles, fin_whale_pulses])
@pytest.mark.parametrize("seconds", [0.5, 2.0])
def test_short_clips_keep_requested_length(make, seconds):
    rate = 8_000
    audio = make(seconds=seconds, rate=rate)
    assert audio.size == int(seconds * rate)
    assert np.isfinite(audio).all()
