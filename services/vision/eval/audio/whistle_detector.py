"""Pressure-cooker whistle event detector using 24 kHz mono normalized audio.

Decodes source recordings in-memory via FFmpeg (from ``imageio_ffmpeg``) to mono
24 kHz floating-point PCM without modifying any source audio file, extracts
FFT spectral features compatible with browser Web Audio ``AnalyserNode``, tracks a
causal ambient noise floor, and counts distinct whistle events via hysteresis,
micro-gap merging, minimum-duration filtering, and cooldown suppression.
"""

from __future__ import annotations

import json
import subprocess
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Iterable

import numpy as np

TARGET_SAMPLE_RATE = 24000
_EPS = 1e-20


@dataclass(frozen=True)
class DetectorConfig:
    """Tuned parameters for causal pressure-cooker whistle event detection."""

    sample_rate: int = TARGET_SAMPLE_RATE
    fft_size: int = 2048
    hop_size: int = 512                  # ~21.33 ms at 24 kHz (~46.9 Hz frame rate)
    band_low_hz: float = 1500.0
    band_high_hz: float = 7500.0
    low_ref_min_hz: float = 100.0
    low_ref_max_hz: float = 1500.0

    # Causal ambient noise-floor tracker (sliding lower quantile over past history)
    baseline_window_sec: float = 8.0
    baseline_percentile: float = 15.0
    baseline_alpha: float = 0.08         # EMA smoothing on quiet-floor updates

    # Per-frame activation and hysteresis thresholds
    trigger_snr_db: float = 18.0         # Band dB above adaptive noise floor to trigger
    release_snr_db: float = 9.0          # Hysteresis hold threshold while inside burst
    abs_min_band_db: float = -35.0       # Reject near-silent digital noise floor
    min_high_to_low_db: float = 4.5      # Reject low-frequency boiling/thud rumble
    min_band_flatness: float = 0.06      # Reject pure narrow tonal rings/chimes/beeps
    min_active_ratio: float = 0.25       # Fraction of high band vs >=100 Hz total power

    # Temporal post-processing
    merge_gap_ms: float = 120.0          # Bridge brief flutter dips inside one whistle
    min_duration_ms: float = 480.0       # Reject transient bangs/clanks/chimes
    cooldown_ms: float = 150.0           # Post-event refractory window after whistle ends

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_json(cls, path: Path | str) -> "DetectorConfig":
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        valid = {k: v for k, v in data.items() if k in cls.__dataclass_fields__}
        return cls(**valid)


@dataclass(frozen=True)
class WhistleEvent:
    """A single detected pressure-cooker whistle burst."""

    start_sec: float
    end_sec: float
    duration_sec: float
    peak_band_db: float
    peak_snr_db: float
    mean_flatness: float

    def to_dict(self) -> dict:
        return {
            "start_sec": round(self.start_sec, 3),
            "end_sec": round(self.end_sec, 3),
            "duration_sec": round(self.duration_sec, 3),
            "peak_band_db": round(self.peak_band_db, 2),
            "peak_snr_db": round(self.peak_snr_db, 2),
            "mean_flatness": round(self.mean_flatness, 4),
        }


@dataclass(frozen=True)
class DetectionResult:
    """Full detection output for a single recording."""

    count: int
    duration_sec: float
    events: list[WhistleEvent]

    def to_dict(self) -> dict:
        return {
            "count": self.count,
            "duration_sec": round(self.duration_sec, 3),
            "events": [e.to_dict() for e in self.events],
        }


def _ffmpeg_exe() -> str:
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def load_normalized_audio(
    path: Path | str,
    target_sr: int = TARGET_SAMPLE_RATE,
) -> tuple[np.ndarray, int]:
    """Decode any audio/video file in-memory to mono ``float64`` at ``target_sr``.

    Original recordings on disk are never modified.
    """
    src = Path(path)
    if not src.exists():
        raise FileNotFoundError(f"Audio file not found: {src}")

    cmd = [
        _ffmpeg_exe(),
        "-v",
        "error",
        "-i",
        str(src),
        "-vn",
        "-f",
        "f32le",
        "-acodec",
        "pcm_f32le",
        "-ac",
        "1",
        "-ar",
        str(target_sr),
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"FFmpeg failed decoding {src}: {err}")

    samples = np.frombuffer(proc.stdout, dtype="<f4").astype(np.float64, copy=True)
    return samples, target_sr


def normalize_audio_array(
    samples: np.ndarray,
    orig_sr: int,
    target_sr: int = TARGET_SAMPLE_RATE,
) -> tuple[np.ndarray, int]:
    """Normalize an in-memory waveform to mono ``float64`` at ``target_sr``."""
    arr = np.asarray(samples, dtype=np.float64)
    if arr.ndim == 2:
        # Downmix (N, C) or (C, N) assuming smaller axis <= 8 is channels
        arr = arr.mean(axis=1) if arr.shape[1] <= arr.shape[0] else arr.mean(axis=0)
    elif arr.ndim > 2:
        raise ValueError(f"Expected 1D or 2D audio array, got shape {arr.shape}")

    arr = np.nan_to_num(arr, nan=0.0, posinf=0.0, neginf=0.0)
    if len(arr) == 0 or orig_sr == target_sr:
        return arr, target_sr

    new_len = max(1, int(round(len(arr) * float(target_sr) / float(orig_sr))))
    old_idx = np.linspace(0.0, len(arr) - 1, num=len(arr))
    new_idx = np.linspace(0.0, len(arr) - 1, num=new_len)
    return np.interp(new_idx, old_idx, arr), target_sr


def compute_frame_features(
    samples: np.ndarray,
    cfg: DetectorConfig,
) -> dict[str, np.ndarray]:
    """Compute per-frame spectral band energy, spectral ratio, and flatness."""
    sr = cfg.sample_rate
    n = cfg.fft_size
    hop = cfg.hop_size

    if len(samples) == 0:
        empty = np.zeros(0, dtype=np.float64)
        return {
            "times": empty,
            "band_db": empty,
            "low_db": empty,
            "band_ratio": empty,
            "flatness": empty,
        }

    x = samples
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))

    win = np.hanning(n)
    win_norm = float(np.sum(win ** 2))
    num_frames = 1 + (len(x) - n) // hop
    idx = np.arange(n)[None, :] + hop * np.arange(num_frames)[:, None]
    frames = x[idx] * win

    power = (np.abs(np.fft.rfft(frames, axis=1)) ** 2) / win_norm
    freqs = np.fft.rfftfreq(n, 1.0 / sr)

    band_mask = (freqs >= cfg.band_low_hz) & (freqs <= cfg.band_high_hz)
    low_mask = (freqs >= cfg.low_ref_min_hz) & (freqs < cfg.low_ref_max_hz)
    tot_mask = freqs >= cfg.low_ref_min_hz

    p_band = power[:, band_mask]
    e_band = p_band.sum(axis=1)
    e_low = power[:, low_mask].sum(axis=1)
    e_tot = power[:, tot_mask].sum(axis=1) + _EPS

    band_db = 10.0 * np.log10(e_band + _EPS)
    low_db = 10.0 * np.log10(e_low + _EPS)
    band_ratio = e_band / e_tot

    mean_p = np.mean(p_band, axis=1) + _EPS
    geom_p = np.exp(np.mean(np.log(p_band + _EPS), axis=1))
    flatness = geom_p / mean_p

    times = (np.arange(num_frames, dtype=np.float64) * hop) / float(sr)
    return {
        "times": times,
        "band_db": band_db,
        "low_db": low_db,
        "band_ratio": band_ratio,
        "flatness": flatness,
    }


def estimate_causal_noise_floor(
    band_db: np.ndarray,
    times: np.ndarray,
    cfg: DetectorConfig,
) -> np.ndarray:
    """Estimate a strictly causal ambient noise floor in dB for each frame.

    Uses a rolling historical lower-percentile tracker with asymmetric smoothing
    so sustained bursts inside short clips or whistles near t=0 do not lock the
    noise floor too high, while continuous kitchen noise adapts smoothly.
    """
    n_frames = len(band_db)
    floor = np.empty(n_frames, dtype=np.float64)
    if n_frames == 0:
        return floor

    win_frames = max(10, int(round(cfg.baseline_window_sec * cfg.sample_rate / cfg.hop_size)))
    skip_frames = int(round(0.08 * cfg.sample_rate / cfg.hop_size)) if n_frames > 25 else 0
    warmup_frames = min(n_frames, max(4, int(round(0.22 * cfg.sample_rate / cfg.hop_size))))

    # Skip container/MP3 startup encoder-padding frames before seeding ambient floor.
    non_pad = np.where(band_db[skip_frames:] > -60.0)[0]
    first_valid = (skip_frames + int(non_pad[0])) if len(non_pad) > 0 else skip_frames
    seed_end = min(n_frames, first_valid + warmup_frames)
    seed_slice = band_db[first_valid:seed_end] if first_valid < seed_end else band_db
    current = float(np.median(seed_slice))

    hist_start = first_valid
    for i in range(n_frames):
        if i < first_valid:
            floor[i] = current
            continue
        lo = max(hist_start, i - win_frames + 1)
        hist_q = float(np.percentile(band_db[lo : i + 1], cfg.baseline_percentile))
        if hist_q < current:
            # Drop rapidly when true quiet background appears after an early burst
            current = 0.5 * current + 0.5 * hist_q
        else:
            current = (1.0 - cfg.baseline_alpha) * current + cfg.baseline_alpha * hist_q
        floor[i] = current
    return floor


def _merge_segments(
    segments: list[tuple[int, int]],
    max_gap_frames: int,
) -> list[tuple[int, int]]:
    if not segments:
        return []
    merged: list[tuple[int, int]] = [segments[0]]
    for start, end in segments[1:]:
        prev_start, prev_end = merged[-1]
        if start - prev_end <= max_gap_frames:
            merged[-1] = (prev_start, max(prev_end, end))
        else:
            merged.append((start, end))
    return merged


def detect_whistles_from_features(
    feats: dict[str, np.ndarray],
    duration_sec: float,
    config: DetectorConfig | None = None,
    has_signal: bool = True,
    precomputed_floor: np.ndarray | None = None,
) -> DetectionResult:
    """Run causal noise-floor tracking and event counting from precomputed features."""
    cfg = config or DetectorConfig()
    if not has_signal:
        return DetectionResult(count=0, duration_sec=duration_sec, events=[])

    times = feats["times"]
    band_db = feats["band_db"]
    low_db = feats["low_db"]
    band_ratio = feats["band_ratio"]
    flatness = feats["flatness"]

    if len(band_db) == 0:
        return DetectionResult(count=0, duration_sec=duration_sec, events=[])

    noise_floor = (
        precomputed_floor
        if precomputed_floor is not None
        else estimate_causal_noise_floor(band_db, times, cfg)
    )
    snr_db = band_db - noise_floor
    high_to_low_db = band_db - low_db

    spectral_ok = (
        (band_db >= cfg.abs_min_band_db)
        & (high_to_low_db >= cfg.min_high_to_low_db)
        & (band_ratio >= cfg.min_active_ratio)
        & (flatness >= cfg.min_band_flatness)
    )

    # Frame-level hysteresis activation
    active = np.zeros(len(band_db), dtype=bool)
    in_burst = False
    for i in range(len(band_db)):
        if not in_burst:
            if spectral_ok[i] and snr_db[i] >= cfg.trigger_snr_db:
                in_burst = True
                active[i] = True
        else:
            if (band_db[i] >= cfg.abs_min_band_db) and (snr_db[i] >= cfg.release_snr_db):
                active[i] = True
            else:
                in_burst = False

    # Extract raw contiguous active frame intervals
    raw_segments: list[tuple[int, int]] = []
    start_idx: int | None = None
    for i, flag in enumerate(active):
        if flag and start_idx is None:
            start_idx = i
        elif not flag and start_idx is not None:
            raw_segments.append((start_idx, i))
            start_idx = None
    if start_idx is not None:
        raw_segments.append((start_idx, len(active)))

    frame_dt = cfg.hop_size / float(cfg.sample_rate)
    max_gap_frames = max(0, int(round((cfg.merge_gap_ms / 1000.0) / frame_dt)))
    min_dur_frames = max(1, int(round((cfg.min_duration_ms / 1000.0) / frame_dt)))
    cooldown_sec = cfg.cooldown_ms / 1000.0

    merged = _merge_segments(raw_segments, max_gap_frames=max_gap_frames)

    events: list[WhistleEvent] = []
    cooldown_until = -1e9
    for s_idx, e_idx in merged:
        if (e_idx - s_idx) < min_dur_frames:
            continue
        t_start = s_idx * frame_dt
        t_end = min(duration_sec, e_idx * frame_dt)
        if t_start < cooldown_until:
            continue
        events.append(
            WhistleEvent(
                start_sec=t_start,
                end_sec=t_end,
                duration_sec=max(0.0, t_end - t_start),
                peak_band_db=float(np.max(band_db[s_idx:e_idx])),
                peak_snr_db=float(np.max(snr_db[s_idx:e_idx])),
                mean_flatness=float(np.mean(flatness[s_idx:e_idx])),
            )
        )
        cooldown_until = t_end + cooldown_sec

    return DetectionResult(
        count=len(events),
        duration_sec=duration_sec,
        events=events,
    )


def detect_whistles_from_array(
    samples: np.ndarray,
    orig_sr: int = TARGET_SAMPLE_RATE,
    config: DetectorConfig | None = None,
) -> DetectionResult:
    """Run normalization and whistle event counting on an in-memory waveform."""
    cfg = config or DetectorConfig()
    norm, sr = normalize_audio_array(samples, orig_sr, target_sr=cfg.sample_rate)
    duration_sec = len(norm) / float(sr)

    if len(norm) == 0 or float(np.max(np.abs(norm))) < 1e-8:
        return DetectionResult(count=0, duration_sec=duration_sec, events=[])

    feats = compute_frame_features(norm, cfg)
    return detect_whistles_from_features(feats, duration_sec, config=cfg, has_signal=True)


def detect_whistles(
    path: Path | str,
    config: DetectorConfig | None = None,
) -> DetectionResult:
    """Load and normalize an audio file to 24 kHz mono, then detect whistles."""
    cfg = config or DetectorConfig()
    samples, sr = load_normalized_audio(path, target_sr=cfg.sample_rate)
    return detect_whistles_from_array(samples, orig_sr=sr, config=cfg)


def evaluate_clips(
    clip_specs: Iterable[tuple[Path | str, int]],
    config: DetectorConfig | None = None,
) -> list[dict]:
    """Run detection over ``(path, true_count)`` pairs and compute error stats."""
    cfg = config or DetectorConfig()
    rows: list[dict] = []
    for clip_path, true_count in clip_specs:
        res = detect_whistles(clip_path, config=cfg)
        pred = res.count
        fp = max(0, pred - true_count)
        fn = max(0, true_count - pred)
        rows.append(
            {
                "file": str(clip_path),
                "true_count": int(true_count),
                "predicted_count": int(pred),
                "exact_match": pred == true_count,
                "false_positives": fp,
                "missed_whistles": fn,
                "duration_sec": round(res.duration_sec, 2),
                "events": [e.to_dict() for e in res.events],
            }
        )
    return rows
