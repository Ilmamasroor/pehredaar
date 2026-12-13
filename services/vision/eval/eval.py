"""Evaluation runner and metrics calculator for services/vision/eval/labels.csv."""

import argparse
import asyncio
import base64
from collections import Counter, defaultdict
import csv
from dataclasses import asdict, dataclass, replace
import json
from pathlib import Path
import subprocess
import sys
import time
from typing import Any

VISION_DIR = Path(__file__).resolve().parent.parent
if str(VISION_DIR) not in sys.path:
    sys.path.insert(0, str(VISION_DIR))

from app.classifier import classify_frame
from app.config import get_settings
from app.constants import STAGES, VISION_MODES, allowed_stages_for_mode
from app.providers import ProviderCallError, ProviderTimeoutError, VisionProvider, build_provider
from app.schemas import ClassifyRequest

REQUIRED_COLUMNS = ("clip", "tSec", "mode", "trueStage")
DEFAULT_LABELS_PATH = Path(__file__).resolve().parent / "labels.csv"
DEFAULT_FRAMES_DIR = Path(__file__).resolve().parent / "frames"


class EvalDataError(Exception):
    """Raised when labels.csv is missing, malformed, or contains invalid values."""


@dataclass(frozen=True)
class LabelRow:
    clip: str
    t_sec: float
    mode: str
    true_stage: str


@dataclass(frozen=True)
class EvalRecord:
    clip: str
    t_sec: float
    mode: str
    true_stage: str
    predicted_stage: str
    confidence: float
    notes: str
    latency_ms: float


def load_labels(labels_path: Path) -> list[LabelRow]:
    """Load and validate labeled evaluation rows from labels.csv."""
    if not labels_path.exists():
        raise EvalDataError(f"Labels file not found: {labels_path}")

    with labels_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise EvalDataError(f"Labels file is empty (missing CSV header): {labels_path}")

        missing_cols = [col for col in REQUIRED_COLUMNS if col not in reader.fieldnames]
        if missing_cols:
            raise EvalDataError(
                f"Labels file missing required columns {missing_cols}; expected {list(REQUIRED_COLUMNS)}"
            )

        rows: list[LabelRow] = []
        for line_num, raw in enumerate(reader, start=2):
            clip = (raw.get("clip") or "").strip()
            t_sec_raw = (raw.get("tSec") or "").strip()
            mode = (raw.get("mode") or "").strip()
            true_stage = (raw.get("trueStage") or "").strip()

            if not clip:
                raise EvalDataError(f"Row {line_num}: 'clip' must not be empty")

            try:
                t_sec = float(t_sec_raw)
            except ValueError as exc:
                raise EvalDataError(f"Row {line_num}: invalid numeric tSec '{t_sec_raw}'") from exc
            if t_sec < 0:
                raise EvalDataError(f"Row {line_num}: tSec must be >= 0, got {t_sec}")

            if mode not in VISION_MODES:
                raise EvalDataError(
                    f"Row {line_num}: unsupported mode '{mode}'; expected one of {sorted(VISION_MODES)}"
                )

            permitted = allowed_stages_for_mode(mode)
            if true_stage not in permitted:
                raise EvalDataError(
                    f"Row {line_num}: invalid trueStage '{true_stage}' for mode '{mode}'"
                )

            rows.append(LabelRow(clip=clip, t_sec=t_sec, mode=mode, true_stage=true_stage))

    return rows


def resolve_frame_path(frames_dir: Path, row: LabelRow) -> Path | None:
    """Locate the frame JPEG file for a labeled (clip, tSec) entry."""
    t_clean = f"{row.t_sec:g}"
    t_int_val = int(row.t_sec) if row.t_sec.is_integer() else None

    candidates: list[Path] = [
        frames_dir / row.clip / f"{t_clean}.jpg",
        frames_dir / row.clip / f"{t_clean}.jpeg",
        frames_dir / f"{row.clip}_{t_clean}.jpg",
        frames_dir / f"{row.clip}_{t_clean}.jpeg",
    ]
    if t_int_val is not None:
        candidates.extend(
            [
                frames_dir / row.clip / f"{row.clip}_{t_int_val:03d}s.jpg",
                frames_dir / row.clip / f"{row.clip}_{t_int_val}s.jpg",
                frames_dir / row.clip / f"{t_int_val}s.jpg",
                frames_dir / row.clip / f"{t_int_val:03d}s.jpg",
                frames_dir / f"{row.clip}_{t_int_val:03d}s.jpg",
                frames_dir / f"{row.clip}_{t_int_val}s.jpg",
            ]
        )

    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None


def are_neighbouring_stages(mode: str, stage_a: str, stage_b: str) -> bool:
    """Return True if two mode-specific stages are adjacent in the mode's progression."""
    ordered = STAGES.get(mode, [])
    if stage_a not in ordered or stage_b not in ordered:
        return False
    return abs(ordered.index(stage_a) - ordered.index(stage_b)) == 1


def compute_metrics(records: list[EvalRecord]) -> dict[str, Any]:
    """Compute overall accuracy, per-stage accuracy, and neighbouring-stage confusion."""
    total = len(records)
    if total == 0:
        return {
            "total": 0,
            "correct": 0,
            "overallAccuracy": None,
            "avgLatencyMs": None,
            "perStage": {},
            "neighbouringConfusion": {},
            "confusionMatrix": {},
            "failures": [],
        }

    correct = sum(1 for r in records if r.predicted_stage == r.true_stage)
    avg_latency_ms = sum(r.latency_ms for r in records) / total

    stage_totals: Counter[tuple[str, str]] = Counter()
    stage_correct: Counter[tuple[str, str]] = Counter()
    neighbour_counts: dict[str, Counter[str]] = defaultdict(Counter)
    confusion_matrix: dict[str, dict[str, Counter[str]]] = defaultdict(lambda: defaultdict(Counter))
    failures: list[dict[str, Any]] = []

    for rec in records:
        key = (rec.mode, rec.true_stage)
        stage_totals[key] += 1
        confusion_matrix[rec.mode][rec.true_stage][rec.predicted_stage] += 1

        if rec.predicted_stage == rec.true_stage:
            stage_correct[key] += 1
        else:
            is_neighbour = are_neighbouring_stages(rec.mode, rec.true_stage, rec.predicted_stage)
            if is_neighbour:
                neighbour_counts[rec.mode][f"{rec.true_stage}->{rec.predicted_stage}"] += 1
            failures.append(
                {
                    "clip": rec.clip,
                    "tSec": rec.t_sec,
                    "mode": rec.mode,
                    "trueStage": rec.true_stage,
                    "predictedStage": rec.predicted_stage,
                    "confidence": rec.confidence,
                    "neighbouring": is_neighbour,
                    "notes": rec.notes,
                }
            )

    per_stage: dict[str, dict[str, Any]] = {}
    for (mode, stage), count in sorted(stage_totals.items()):
        hits = stage_correct[(mode, stage)]
        per_stage[f"{mode}:{stage}"] = {
            "mode": mode,
            "stage": stage,
            "total": count,
            "correct": hits,
            "accuracy": hits / count,
        }

    neighbouring_confusion = {
        mode: dict(sorted(pairs.items())) for mode, pairs in sorted(neighbour_counts.items())
    }
    matrix_dict = {
        mode: {
            true_stage: dict(sorted(preds.items()))
            for true_stage, preds in sorted(by_true.items())
        }
        for mode, by_true in sorted(confusion_matrix.items())
    }

    return {
        "total": total,
        "correct": correct,
        "overallAccuracy": correct / total,
        "avgLatencyMs": avg_latency_ms,
        "perStage": per_stage,
        "neighbouringConfusion": neighbouring_confusion,
        "confusionMatrix": matrix_dict,
        "failures": failures,
    }


def _resize_jpeg_max_width(frame_path: Path, max_width: int) -> bytes:
    """Resize JPEG bytes in memory to <= max_width px wide without modifying disk."""
    import imageio_ffmpeg

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(frame_path),
        "-vf",
        f"scale='min({max_width},iw)':-2",
        "-frames:v",
        "1",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-q:v",
        "5",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, capture_output=True, check=True, timeout=15)
    if not proc.stdout.startswith(b"\xff\xd8\xff"):
        raise RuntimeError(f"ffmpeg did not produce valid JPEG bytes for {frame_path}")
    return proc.stdout


async def evaluate_rows(
    rows: list[LabelRow],
    frames_dir: Path,
    *,
    provider: VisionProvider,
    max_width: int | None = None,
    delay_seconds: float = 0.0,
    max_retries: int = 0,
) -> tuple[list[EvalRecord], list[dict[str, Any]], list[dict[str, Any]]]:
    """Run classification across labeled rows (ordered by clip and tSec) with clip history."""
    ordered_rows = sorted(rows, key=lambda r: (r.clip, r.t_sec))
    history_by_clip: dict[str, list[str]] = defaultdict(list)
    records: list[EvalRecord] = []
    missing_frames: list[dict[str, Any]] = []
    api_errors: list[dict[str, Any]] = []

    for idx, row in enumerate(ordered_rows):
        frame_path = resolve_frame_path(frames_dir, row)
        if frame_path is None:
            missing_frames.append({"clip": row.clip, "tSec": row.t_sec, "mode": row.mode})
            continue

        if idx > 0 and delay_seconds > 0:
            await asyncio.sleep(delay_seconds)

        raw_bytes = (
            _resize_jpeg_max_width(frame_path, max_width)
            if max_width is not None
            else frame_path.read_bytes()
        )
        image_b64 = base64.b64encode(raw_bytes).decode("ascii")
        history = history_by_clip[row.clip][-3:]
        request = ClassifyRequest(mode=row.mode, imageBase64=image_b64, history=history)

        result = None
        elapsed_ms = 0.0
        for attempt in range(max_retries + 1):
            started = time.perf_counter()
            try:
                result = await classify_frame(request, provider=provider)
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                break
            except ProviderTimeoutError as exc:
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                api_errors.append(
                    {
                        "clip": row.clip,
                        "tSec": row.t_sec,
                        "mode": row.mode,
                        "trueStage": row.true_stage,
                        "errorType": "TIMEOUT",
                        "error": str(exc),
                        "latencyMs": elapsed_ms,
                    }
                )
                break
            except ProviderCallError as exc:
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                msg = str(exc)
                if "HTTP 429" in msg and attempt < max_retries:
                    await asyncio.sleep(5.0 * (2**attempt))
                    continue
                api_errors.append(
                    {
                        "clip": row.clip,
                        "tSec": row.t_sec,
                        "mode": row.mode,
                        "trueStage": row.true_stage,
                        "errorType": "PROVIDER_ERROR",
                        "error": msg,
                        "latencyMs": elapsed_ms,
                    }
                )
                break

        if result is None:
            continue

        history_by_clip[row.clip].append(result.stage)
        records.append(
            EvalRecord(
                clip=row.clip,
                t_sec=row.t_sec,
                mode=row.mode,
                true_stage=row.true_stage,
                predicted_stage=result.stage,
                confidence=result.confidence,
                notes=result.notes or "",
                latency_ms=elapsed_ms,
            )
        )

    return records, missing_frames, api_errors


def format_report(
    metrics: dict[str, Any],
    missing_frames: list[dict[str, Any]],
    api_errors: list[dict[str, Any]] | None = None,
) -> str:
    """Format evaluation metrics, confusion matrix, and failure details."""
    api_errors = api_errors or []
    lines = ["Pehredaar Vision Evaluation Report"]
    if metrics["total"] == 0:
        lines.append("No labeled frames evaluated.")
    else:
        lines.append(
            f"Overall accuracy: {metrics['overallAccuracy']:.2%} ({metrics['correct']}/{metrics['total']})"
        )
        lines.append(f"Average latency: {metrics['avgLatencyMs']:.1f} ms")

    if missing_frames:
        lines.append(f"Missing frame files skipped: {len(missing_frames)}")
    if api_errors:
        lines.append(f"API errors (not evaluated): {len(api_errors)}")

    if metrics["total"] > 0:
        lines.append("\nAccuracy per stage:")
        for key, stats in metrics["perStage"].items():
            lines.append(f"  {key}: {stats['accuracy']:.2%} ({stats['correct']}/{stats['total']})")

        lines.append("\nConfusion between neighbouring stages:")
        if not metrics["neighbouringConfusion"]:
            lines.append("  None")
        else:
            for mode, pairs in metrics["neighbouringConfusion"].items():
                for pair, count in pairs.items():
                    lines.append(f"  {mode} {pair}: {count}")

        lines.append("\nConfusion matrix:")
        for mode, by_true in metrics["confusionMatrix"].items():
            lines.append(f"  {mode}:")
            for true_stage, preds in by_true.items():
                preds_str = ", ".join(f"{pred}={cnt}" for pred, cnt in preds.items())
                lines.append(f"    {true_stage} -> {preds_str}")

        lines.append("\nFailed frames (misclassifications):")
        if not metrics["failures"]:
            lines.append("  None")
        else:
            for item in metrics["failures"]:
                tag = "neighbour" if item["neighbouring"] else "non-neighbour"
                lines.append(
                    f"  {item['clip']} t={item['tSec']:g}s [{item['mode']}] "
                    f"{item['trueStage']} -> {item['predictedStage']} "
                    f"(conf={item['confidence']:.2f}, {tag}, notes={item['notes']!r})"
                )

    if api_errors:
        lines.append("\nAPI failure details:")
        for err in api_errors:
            lines.append(
                f"  {err['clip']} t={err['tSec']:g}s [{err['mode']}] "
                f"true={err['trueStage']} [{err['errorType']}] {err['error']}"
            )

    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Evaluate Pehredaar Vision classifier against labels.csv")
    parser.add_argument("--labels", type=Path, default=DEFAULT_LABELS_PATH, help="Path to labels.csv")
    parser.add_argument("--frames-dir", type=Path, default=DEFAULT_FRAMES_DIR, help="Directory of JPEG frames")
    parser.add_argument("--provider", choices=["gemini", "groq"], default=None, help="Override MODEL_PROVIDER")
    parser.add_argument("--model", default=None, help="Override MODEL_NAME")
    parser.add_argument("--limit", type=int, default=None, help="Optional max number of rows (e.g. 10)")
    parser.add_argument("--max-width", type=int, default=None, help="Optional max JPEG width in px")
    parser.add_argument("--delay", type=float, default=0.0, help="Optional seconds between requests")
    parser.add_argument("--max-retries", type=int, default=0, help="Optional max retries on HTTP 429")
    parser.add_argument("--json-out", type=Path, default=None, help="Optional path to save JSON report")
    args = parser.parse_args(argv)

    try:
        rows = load_labels(args.labels)
    except EvalDataError as exc:
        print(f"Evaluation input error: {exc}", file=sys.stderr)
        return 1

    if not rows:
        print(f"No labeled rows found in {args.labels}. Add labeled clips before running evaluation.")
        return 0

    rows = sorted(rows, key=lambda r: (r.clip, r.t_sec))

    if args.limit is not None:
        if args.limit <= 0:
            print("--limit must be a positive integer", file=sys.stderr)
            return 1
        rows = rows[: args.limit]

    if args.max_width is not None and args.max_width <= 0:
        print("--max-width must be a positive integer", file=sys.stderr)
        return 1
    if args.delay < 0:
        print("--delay must be >= 0", file=sys.stderr)
        return 1
    if args.max_retries < 0:
        print("--max-retries must be >= 0", file=sys.stderr)
        return 1

    settings = get_settings()
    if args.provider is not None:
        settings = replace(settings, model_provider=args.provider)
    if args.model is not None:
        settings = replace(settings, model_name=args.model)

    provider = build_provider(settings)
    records, missing_frames, api_errors = asyncio.run(
        evaluate_rows(
            rows,
            args.frames_dir,
            provider=provider,
            max_width=args.max_width,
            delay_seconds=args.delay,
            max_retries=args.max_retries,
        )
    )
    metrics = compute_metrics(records)
    print(format_report(metrics, missing_frames, api_errors))

    if args.json_out is not None:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "provider": settings.model_provider,
            "model": settings.model_name,
            "timeoutSeconds": settings.timeout_seconds,
            "maxWidth": args.max_width,
            "delaySeconds": args.delay,
            "maxRetries429": args.max_retries,
            "totalRows": len(rows),
            "metrics": metrics,
            "missingFrames": missing_frames,
            "apiErrors": api_errors,
            "records": [asdict(r) for r in records],
        }
        args.json_out.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    return 0 if records else 1


if __name__ == "__main__":
    raise SystemExit(main())
