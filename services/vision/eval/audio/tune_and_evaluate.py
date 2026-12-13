"""Tune and evaluate the whistle detector against ground_truth.csv."""

from __future__ import annotations

import csv
import itertools
import json
from pathlib import Path

from whistle_detector import (
    DetectorConfig,
    compute_frame_features,
    detect_whistles_from_array,
    detect_whistles_from_features,
    estimate_causal_noise_floor,
    load_normalized_audio,
)

AUDIO_ROOT = Path(__file__).resolve().parent
GT_CSV = AUDIO_ROOT / "ground_truth.csv"
CONFIG_OUT = AUDIO_ROOT / "tuned_config.json"
RESULTS_OUT = AUDIO_ROOT / "whistle_eval_results.json"


def load_ground_truth(csv_path: Path = GT_CSV) -> list[dict]:
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        r["true_count"] = int(r["true_count"])
    return rows


def score_from_cache(
    cached_features: list[tuple[dict, dict, np.ndarray, float]],
    cfg: DetectorConfig,
) -> dict:
    per_clip = []
    exact = 0
    total_fp = 0
    total_fn = 0
    abs_err = 0

    for meta, feats, floor, dur in cached_features:
        res = detect_whistles_from_features(
            feats, dur, config=cfg, has_signal=True, precomputed_floor=floor
        )
        true_c = meta["true_count"]
        pred_c = res.count
        fp = max(0, pred_c - true_c)
        fn = max(0, true_c - pred_c)
        is_exact = pred_c == true_c
        if is_exact:
            exact += 1
        total_fp += fp
        total_fn += fn
        abs_err += abs(pred_c - true_c)
        per_clip.append(
            {
                "file": meta["file"],
                "source": meta["source"],
                "manifest_label": meta["manifest_label"],
                "true_count": true_c,
                "predicted_count": pred_c,
                "exact_match": is_exact,
                "false_positives": fp,
                "missed_whistles": fn,
                "duration_sec": round(res.duration_sec, 2),
                "events": [e.to_dict() for e in res.events],
            }
        )

    n = len(per_clip)
    return {
        "total_clips": n,
        "exact_matches": exact,
        "exact_accuracy": round(exact / n, 4) if n else 0.0,
        "total_false_positives": total_fp,
        "total_missed_whistles": total_fn,
        "total_abs_error": abs_err,
        "per_clip": per_clip,
    }


def tune() -> tuple[DetectorConfig, dict]:
    gt_rows = load_ground_truth()
    preloaded = []
    for r in gt_rows:
        path = AUDIO_ROOT / r["file"]
        samples, sr = load_normalized_audio(path)
        preloaded.append((r, samples, sr))

    bands = [(1500.0, 5000.0), (1500.0, 7500.0), (1500.0, 8000.0)]
    feature_cache: dict[tuple[float, float], list[tuple[dict, dict, object, float]]] = {}
    for b_lo, b_hi in bands:
        base_cfg = DetectorConfig(band_low_hz=b_lo, band_high_hz=b_hi)
        items = []
        for meta, samples, sr in preloaded:
            feats = compute_frame_features(samples, base_cfg)
            floor = estimate_causal_noise_floor(feats["band_db"], feats["times"], base_cfg)
            items.append((meta, feats, floor, len(samples) / float(sr)))
        feature_cache[(b_lo, b_hi)] = items

    best_cfg = None
    best_summary = None
    best_key = (-1, 10**9, 10**9, 10**9)

    for (b_lo, b_hi), trig, rel, h2l, gap_ms, min_dur, cd_ms in itertools.product(
        bands,
        [14.0, 16.0, 18.0],
        [9.0, 11.0, 13.0],
        [3.0, 4.5, 6.0],
        [120.0, 160.0],
        [340.0, 380.0, 420.0, 480.0],
        [150.0, 220.0, 600.0],
    ):
        if rel >= trig:
            continue
        cfg = DetectorConfig(
            band_low_hz=b_lo,
            band_high_hz=b_hi,
            trigger_snr_db=trig,
            release_snr_db=rel,
            min_high_to_low_db=h2l,
            merge_gap_ms=gap_ms,
            min_duration_ms=min_dur,
            cooldown_ms=cd_ms,
        )
        summary = score_from_cache(feature_cache[(b_lo, b_hi)], cfg)
        rank_key = (
            summary["exact_matches"],
            -summary["total_false_positives"],
            -summary["total_abs_error"],
            min_dur,
        )
        if rank_key > best_key:
            best_key = rank_key
            best_cfg = cfg
            best_summary = summary

    assert best_cfg is not None and best_summary is not None
    # Verify end-to-end equivalence directly through detect_whistles_from_array
    e2e_per_clip = []
    exact = 0
    total_fp = 0
    total_fn = 0
    abs_err = 0
    for meta, samples, sr in preloaded:
        res = detect_whistles_from_array(samples, orig_sr=sr, config=best_cfg)
        true_c = meta["true_count"]
        pred_c = res.count
        fp = max(0, pred_c - true_c)
        fn = max(0, true_c - pred_c)
        is_exact = pred_c == true_c
        exact += int(is_exact)
        total_fp += fp
        total_fn += fn
        abs_err += abs(pred_c - true_c)
        e2e_per_clip.append(
            {
                "file": meta["file"],
                "source": meta["source"],
                "manifest_label": meta["manifest_label"],
                "true_count": true_c,
                "predicted_count": pred_c,
                "exact_match": is_exact,
                "false_positives": fp,
                "missed_whistles": fn,
                "duration_sec": round(res.duration_sec, 2),
                "events": [e.to_dict() for e in res.events],
            }
        )
    assert exact == best_summary["exact_matches"]
    e2e_summary = {
        "total_clips": len(e2e_per_clip),
        "exact_matches": exact,
        "exact_accuracy": round(exact / len(e2e_per_clip), 4) if e2e_per_clip else 0.0,
        "total_false_positives": total_fp,
        "total_missed_whistles": total_fn,
        "total_abs_error": abs_err,
        "per_clip": e2e_per_clip,
    }
    return best_cfg, e2e_summary


def main() -> None:
    best_cfg, summary = tune()
    CONFIG_OUT.write_text(json.dumps(best_cfg.to_dict(), indent=2), encoding="utf-8")
    payload = {
        "config": best_cfg.to_dict(),
        "summary": {k: v for k, v in summary.items() if k != "per_clip"},
        "per_clip": summary["per_clip"],
    }
    RESULTS_OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    s = payload["summary"]
    print(
        f"EXACT: {s['exact_matches']}/{s['total_clips']} "
        f"({s['exact_accuracy']*100:.1f}%) | "
        f"FP={s['total_false_positives']} | FN={s['total_missed_whistles']}"
    )
    print("CONFIG:", best_cfg)
    for row in payload["per_clip"]:
        mark = "OK" if row["exact_match"] else "MISS"
        print(
            f"  [{mark:4s}] {row['file']:36s} true={row['true_count']} pred={row['predicted_count']} "
            f"fp={row['false_positives']} fn={row['missed_whistles']}"
        )


if __name__ == "__main__":
    main()
