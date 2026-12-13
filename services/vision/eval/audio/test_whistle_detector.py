"""Automated tests for 24 kHz mono audio normalization and whistle event detection."""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pytest

AUDIO_ROOT = Path(__file__).resolve().parent
if str(AUDIO_ROOT) not in sys.path:
    sys.path.insert(0, str(AUDIO_ROOT))

from whistle_detector import (  # noqa: E402
    TARGET_SAMPLE_RATE,
    DetectorConfig,
    detect_whistles,
    detect_whistles_from_array,
    load_normalized_audio,
    normalize_audio_array,
)


def _synth_steam_burst(
    rng: np.random.Generator,
    duration_sec: float,
    sr: int = TARGET_SAMPLE_RATE,
    amp: float = 0.25,
) -> np.ndarray:
    """Create broadband high-frequency steam-whistle noise (2–7.5 kHz weighted)."""
    n = int(round(duration_sec * sr))
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    mask = ((freqs >= 1800.0) & (freqs <= 7200.0)).astype(np.float64)
    burst = np.fft.irfft(spec * mask, n=n)
    burst = burst / (np.max(np.abs(burst)) + 1e-12) * amp
    return burst


def _build_timeline(
    total_sec: float,
    bursts: list[tuple[float, float, float]],
    sr: int = TARGET_SAMPLE_RATE,
    bg_amp: float = 0.005,
    seed: int = 42,
) -> np.ndarray:
    """Build deterministic waveform with quiet background and timed whistle bursts."""
    rng = np.random.default_rng(seed)
    x = rng.standard_normal(int(round(total_sec * sr))) * bg_amp
    for t_start, t_end, amp in bursts:
        i0 = int(round(t_start * sr))
        i1 = int(round(t_end * sr))
        x[i0:i1] += _synth_steam_burst(rng, (i1 - i0) / float(sr), sr=sr, amp=amp)
    return x


def test_tuned_config_matches_defaults() -> None:
    cfg_path = AUDIO_ROOT / "tuned_config.json"
    assert cfg_path.exists()
    loaded = DetectorConfig.from_json(cfg_path)
    assert loaded == DetectorConfig()
    raw = json.loads(cfg_path.read_text(encoding="utf-8"))
    assert raw["sample_rate"] == 24000
    assert raw["fft_size"] == 2048


def test_normalization_preserves_originals_and_handles_channels_and_rates() -> None:
    # 1. Array resampling & stereo downmix
    stereo_48k = np.column_stack(
        [np.sin(2 * np.pi * 1000 * np.arange(48000) / 48000.0)] * 2
    )
    norm, sr = normalize_audio_array(stereo_48k, orig_sr=48000, target_sr=24000)
    assert sr == 24000
    assert norm.ndim == 1
    assert len(norm) == 24000

    # 2. File decode normalizes 16 kHz / 48 kHz recordings to 24 kHz mono without mutation
    samples_files = [
        AUDIO_ROOT / "synthetic" / "PC_WHISTLE_SYN_001.wav",
        AUDIO_ROOT / "negatives" / "NO_WHISTLE_002.mp3",
    ]
    before_hashes = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in samples_files}
    for p in samples_files:
        wav, out_sr = load_normalized_audio(p)
        assert out_sr == 24000
        assert wav.ndim == 1
        assert len(wav) > 24000
    for p, digest in before_hashes.items():
        assert hashlib.sha256(p.read_bytes()).hexdigest() == digest


def test_silence_and_empty_inputs_return_zero() -> None:
    assert detect_whistles_from_array(np.zeros(0), orig_sr=24000).count == 0
    assert detect_whistles_from_array(np.zeros(24000 * 3), orig_sr=24000).count == 0

    ultra_quiet = np.random.default_rng(1).standard_normal(24000 * 4) * 1e-6
    res = detect_whistles_from_array(ultra_quiet, orig_sr=24000)
    assert res.count == 0
    assert res.events == []


def test_background_noise_tonal_chimes_and_short_transients_rejected() -> None:
    sr = 24000
    n = sr * 6
    t = np.arange(n) / float(sr)
    rng = np.random.default_rng(7)

    # 1. Continuous steady high-freq kitchen sizzle/fan noise -> 0 events
    steady_hiss = _synth_steam_burst(rng, 6.0, sr=sr, amp=0.15)
    assert detect_whistles_from_array(steady_hiss, orig_sr=sr).count == 0

    # 2. Low-frequency boiling rumble (200 Hz - 700 Hz) burst -> 0 events
    low_rumble = rng.standard_normal(n) * 0.005
    low_burst = 0.35 * np.sin(2 * np.pi * 400.0 * t[: sr * 2])
    low_rumble[sr * 2 : sr * 4] += low_burst
    assert detect_whistles_from_array(low_rumble, orig_sr=sr).count == 0

    # 3. Pure narrow tonal sine chime at 3 kHz (1.0 s long) -> rejected by flatness gate
    tonal_chime = rng.standard_normal(n) * 0.005
    tonal_chime[sr * 2 : sr * 3] += 0.3 * np.sin(2 * np.pi * 3000.0 * t[:sr])
    assert detect_whistles_from_array(tonal_chime, orig_sr=sr).count == 0

    # 4. Short 180 ms broadband clank/impact -> rejected by min_duration_ms (480 ms)
    short_bang = _build_timeline(4.0, [(1.5, 1.68, 0.3)], sr=sr)
    assert detect_whistles_from_array(short_bang, orig_sr=sr).count == 0


def test_repeated_whistles_and_micro_gap_merging() -> None:
    # Two clean bursts separated by 1.2s gap + 1 burst with an 80ms internal dip
    wf = _build_timeline(
        total_sec=8.0,
        bursts=[
            (1.0, 1.8, 0.30),     # whistle 1 (0.80 s)
            (3.0, 3.45, 0.30),    # whistle 2 part A
            (3.52, 4.10, 0.30),   # 70 ms micro-gap <= 120 ms -> merged into whistle 2
            (5.5, 6.4, 0.30),     # whistle 3 (0.90 s)
        ],
        seed=11,
    )
    res = detect_whistles_from_array(wf, orig_sr=24000)
    assert res.count == 3
    assert res.events[1].duration_sec >= 0.95


def test_cooldown_suppresses_echo_inside_window_and_allows_after() -> None:
    cfg = DetectorConfig(cooldown_ms=1000.0, merge_gap_ms=120.0, min_duration_ms=480.0)
    wf = _build_timeline(
        total_sec=8.0,
        bursts=[
            (1.0, 1.8, 0.30),    # Event 1 ends at ~1.8s -> cooldown until ~2.8s
            (2.2, 2.75, 0.30),   # Starts 0.4s after end (< 1.0s cooldown) -> suppressed
            (3.8, 4.6, 0.30),    # Starts 2.0s after end (> 1.0s cooldown) -> Event 2
        ],
        seed=23,
    )
    res = detect_whistles_from_array(wf, orig_sr=24000, config=cfg)
    assert res.count == 2
    assert res.events[0].start_sec == pytest.approx(1.0, abs=0.15)
    assert res.events[1].start_sec == pytest.approx(3.8, abs=0.15)


def test_real_and_negative_recordings_smoke() -> None:
    assert detect_whistles(AUDIO_ROOT / "generated" / "WHISTLE_001.wav").count == 4
    assert detect_whistles(AUDIO_ROOT / "generated" / "NO_WHISTLE_001.wav").count == 0
    assert detect_whistles(AUDIO_ROOT / "negatives" / "NO_WHISTLE_002.mp3").count == 0
    assert detect_whistles(AUDIO_ROOT / "negatives" / "NO_WHISTLE_012.wav").count == 0
    assert detect_whistles(AUDIO_ROOT / "negatives" / "NO_WHISTLE_027.wav").count == 0
