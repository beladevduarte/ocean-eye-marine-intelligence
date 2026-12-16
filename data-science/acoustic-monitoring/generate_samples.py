"""Gera os WAVs sintéticos de demonstração em samples/.

Uso: python generate_samples.py
"""

from pathlib import Path

from ocean_acoustics.synth import dolphin_whistles, fin_whale_pulses, humpback_song, to_wav_bytes

SAMPLES = {
    "jubarte-sintetico.wav": (humpback_song(), 16_000),
    "golfinho-sintetico.wav": (dolphin_whistles(), 48_000),
    "baleia-fin-sintetico.wav": (fin_whale_pulses(), 2_000),
}


def main() -> None:
    out = Path(__file__).parent / "samples"
    out.mkdir(exist_ok=True)
    for name, (audio, rate) in SAMPLES.items():
        (out / name).write_bytes(to_wav_bytes(audio, rate))
        print(f"{name}: {audio.size / rate:.1f} s a {rate} Hz")


if __name__ == "__main__":
    main()
