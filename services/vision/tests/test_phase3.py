"""Phase 3 tests: eval/eval.py CSV validation, frame lookup, history flow, and metrics."""

import json
from pathlib import Path
import sys

import pytest

VISION_DIR = Path(__file__).resolve().parent.parent
if str(VISION_DIR) not in sys.path:
    sys.path.insert(0, str(VISION_DIR))

from app.providers import ProviderCallError, ProviderTimeoutError
from eval.eval import (
    EvalDataError,
    EvalRecord,
    LabelRow,
    are_neighbouring_stages,
    compute_metrics,
    evaluate_rows,
    format_report,
    load_labels,
    main as eval_main,
    resolve_frame_path,
)


class StubProvider:
    """Deterministic stub provider recording prompts/history for evaluation tests."""

    def __init__(self, responses: list[dict | Exception]) -> None:
        self.responses = list(responses)
        self.user_prompts: list[str] = []

    async def generate(self, *, system_prompt: str, user_prompt: str, image_base64: str) -> str:
        self.user_prompts.append(user_prompt)
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return json.dumps(item)


def test_repo_labels_csv_is_valid_and_nonempty(tmp_path: Path) -> None:
    rows = load_labels(VISION_DIR / "eval" / "labels.csv")
    assert rows

    empty_csv = tmp_path / "empty.csv"
    empty_csv.write_text("clip,tSec,mode,trueStage\n", encoding="utf-8")
    assert eval_main(["--labels", str(empty_csv)]) == 0


def test_load_labels_rejects_missing_columns_and_invalid_rows(tmp_path: Path) -> None:
    missing_file = tmp_path / "missing.csv"
    with pytest.raises(EvalDataError, match="not found"):
        load_labels(missing_file)

    bad_header = tmp_path / "bad_header.csv"
    bad_header.write_text("clip,tSec,mode\n", encoding="utf-8")
    with pytest.raises(EvalDataError, match="missing required columns"):
        load_labels(bad_header)

    bad_mode = tmp_path / "bad_mode.csv"
    bad_mode.write_text("clip,tSec,mode,trueStage\nc1,2,PRESSURE_COOKER,CALM\n", encoding="utf-8")
    with pytest.raises(EvalDataError, match="unsupported mode"):
        load_labels(bad_mode)

    bad_stage = tmp_path / "bad_stage.csv"
    bad_stage.write_text("clip,tSec,mode,trueStage\nc1,2,MILK,GOLDEN\n", encoding="utf-8")
    with pytest.raises(EvalDataError, match="invalid trueStage"):
        load_labels(bad_stage)

    bad_tsec = tmp_path / "bad_tsec.csv"
    bad_tsec.write_text("clip,tSec,mode,trueStage\nc1,-1,MILK,CALM\n", encoding="utf-8")
    with pytest.raises(EvalDataError, match="tSec must be >= 0"):
        load_labels(bad_tsec)


def test_resolve_frame_path_supports_zero_padded_and_existing_formats(tmp_path: Path) -> None:
    frames_dir = tmp_path / "frames"
    clip_dir = frames_dir / "clipA"
    clip_dir.mkdir(parents=True)

    # Zero-padded filenames inside clip directory (prefixed and unprefixed)
    for sec in (0, 2, 10, 120):
        target = clip_dir / f"{sec:03d}s.jpg"
        target.write_bytes(b"\xff\xd8\xff\xe0jpeg")
        row = LabelRow(clip="clipA", t_sec=float(sec), mode="MILK", true_stage="CALM")
        assert resolve_frame_path(frames_dir, row) == target

    prefixed_dir = frames_dir / "MILK_CLIP_01"
    prefixed_dir.mkdir(parents=True)
    prefixed_target = prefixed_dir / "MILK_CLIP_01_000s.jpg"
    prefixed_target.write_bytes(b"\xff\xd8\xff\xe0jpeg")
    assert resolve_frame_path(
        frames_dir,
        LabelRow(clip="MILK_CLIP_01", t_sec=0.0, mode="MILK", true_stage="CALM"),
    ) == prefixed_target

    # Preserve all existing supported formats
    cases = [
        ("clipB", 4.0, frames_dir / "clipB" / "4.jpg"),
        ("clipC", 4.0, frames_dir / "clipC" / "4.jpeg"),
        ("clipD", 4.0, frames_dir / "clipD_4.jpg"),
        ("clipE", 4.0, frames_dir / "clipE_4.jpeg"),
        ("clipF", 4.0, frames_dir / "clipF" / "4s.jpg"),
        ("clipG", 4.0, frames_dir / "clipG_4s.jpg"),
        ("clipH", 2.5, frames_dir / "clipH" / "2.5.jpg"),
    ]
    for clip, t_sec, path in cases:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"\xff\xd8\xff\xe0jpeg")
        row = LabelRow(clip=clip, t_sec=t_sec, mode="MILK", true_stage="CALM")
        assert resolve_frame_path(frames_dir, row) == path


def test_are_neighbouring_stages() -> None:
    assert are_neighbouring_stages("MILK", "CALM", "STEAMING") is True
    assert are_neighbouring_stages("MILK", "RISING", "NEAR_RIM") is True
    assert are_neighbouring_stages("MILK", "CALM", "NEAR_RIM") is False
    assert are_neighbouring_stages("MILK", "RISING", "SMOKE") is False
    assert are_neighbouring_stages("ONION", "GOLDEN", "BROWN") is True


def test_compute_metrics_accuracy_and_neighbouring_confusion() -> None:
    records = [
        EvalRecord("c1", 0.0, "MILK", "CALM", "CALM", 0.9, "still", 100.0),
        EvalRecord("c1", 2.0, "MILK", "STEAMING", "RISING", 0.7, "foam early", 200.0),
        EvalRecord("c1", 4.0, "MILK", "RISING", "RISING", 0.85, "climbing", 150.0),
        EvalRecord("c2", 0.0, "ONION", "GOLDEN", "RAW", 0.5, "distant", 150.0),
    ]
    metrics = compute_metrics(records)

    assert metrics["total"] == 4
    assert metrics["correct"] == 2
    assert metrics["overallAccuracy"] == pytest.approx(0.5)
    assert metrics["avgLatencyMs"] == pytest.approx(150.0)
    assert metrics["perStage"]["MILK:CALM"]["accuracy"] == pytest.approx(1.0)
    assert metrics["perStage"]["MILK:STEAMING"]["accuracy"] == pytest.approx(0.0)
    assert metrics["neighbouringConfusion"] == {"MILK": {"STEAMING->RISING": 1}}
    assert len(metrics["failures"]) == 2

    report = format_report(metrics, [])
    assert "Overall accuracy: 50.00% (2/4)" in report
    assert "MILK STEAMING->RISING: 1" in report
    assert "Confusion matrix:" in report
    assert "STEAMING -> RISING=1" in report
    assert "Failed frames (misclassifications):" in report
    assert "c1 t=2s [MILK] STEAMING -> RISING" in report
    assert "c2 t=0s [ONION] GOLDEN -> RAW" in report


@pytest.mark.anyio
async def test_evaluate_rows_orders_by_tsec_passes_history_and_tracks_missing(tmp_path: Path) -> None:
    labels_csv = tmp_path / "labels.csv"
    labels_csv.write_text(
        "clip,tSec,mode,trueStage\n"
        "clip1,4,MILK,RISING\n"
        "clip1,0,MILK,CALM\n"
        "clip1,2,MILK,STEAMING\n"
        "clip1,6,MILK,NEAR_RIM\n",
        encoding="utf-8",
    )
    frames_dir = tmp_path / "frames"
    (frames_dir / "clip1").mkdir(parents=True)
    for t in (0, 2, 4):
        (frames_dir / "clip1" / f"{t}.jpg").write_bytes(b"\xff\xd8\xff\xe0jpeg")
    # 6.jpg intentionally omitted to verify missing frame reporting

    rows = load_labels(labels_csv)
    assert resolve_frame_path(frames_dir, rows[0]) == frames_dir / "clip1" / "4.jpg"

    stub = StubProvider(
        [
            {"stage": "CALM", "confidence": 0.9, "notes": "calm milk"},
            {"stage": "STEAMING", "confidence": 0.8, "notes": "steam visible"},
            {"stage": "RISING", "confidence": 0.85, "notes": "foam climbing"},
        ]
    )
    records, missing, api_errors = await evaluate_rows(rows, frames_dir, provider=stub)

    assert len(records) == 3
    assert [r.t_sec for r in records] == [0.0, 2.0, 4.0]
    assert missing == [{"clip": "clip1", "tSec": 6.0, "mode": "MILK"}]
    assert api_errors == []
    assert "Recent stage history (oldest first): [none]" in stub.user_prompts[0]
    assert "Recent stage history (oldest first): [CALM]" in stub.user_prompts[1]
    assert "Recent stage history (oldest first): [CALM, STEAMING]" in stub.user_prompts[2]


@pytest.mark.anyio
async def test_evaluate_rows_records_api_errors_without_fabricating_predictions(tmp_path: Path) -> None:
    labels_csv = tmp_path / "labels.csv"
    labels_csv.write_text(
        "clip,tSec,mode,trueStage\n"
        "clip1,0,MILK,CALM\n"
        "clip1,2,MILK,STEAMING\n"
        "clip1,4,MILK,RISING\n"
        "clip1,6,MILK,NEAR_RIM\n",
        encoding="utf-8",
    )
    frames_dir = tmp_path / "frames"
    (frames_dir / "clip1").mkdir(parents=True)
    for t in (0, 2, 4, 6):
        (frames_dir / "clip1" / f"{t}.jpg").write_bytes(b"\xff\xd8\xff\xe0jpeg")

    rows = load_labels(labels_csv)
    stub = StubProvider(
        [
            {"stage": "CALM", "confidence": 0.9, "notes": "calm milk"},
            ProviderTimeoutError("timed out"),
            ProviderCallError("rate limit 429"),
            {"stage": "NEAR_RIM", "confidence": 0.88, "notes": "near rim"},
        ]
    )
    records, missing, api_errors = await evaluate_rows(rows, frames_dir, provider=stub)

    assert missing == []
    assert [r.t_sec for r in records] == [0.0, 6.0]
    assert [r.predicted_stage for r in records] == ["CALM", "NEAR_RIM"]
    assert len(api_errors) == 2
    assert api_errors[0]["errorType"] == "TIMEOUT"
    assert api_errors[1]["errorType"] == "PROVIDER_ERROR"
    # Failed API calls must not inject fabricated stages into history
    assert "Recent stage history (oldest first): [CALM]" in stub.user_prompts[3]

    report = format_report(compute_metrics(records), missing, api_errors)
    assert "API errors (not evaluated): 2" in report
    assert "API failure details:" in report
    assert "[TIMEOUT]" in report
    assert "[PROVIDER_ERROR]" in report


def test_eval_main_sorts_chronologically_before_limit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    labels_csv = tmp_path / "labels.csv"
    labels_csv.write_text(
        "clip,tSec,mode,trueStage\n"
        "clip1,4,MILK,RISING\n"
        "clip1,0,MILK,CALM\n"
        "clip1,2,MILK,STEAMING\n",
        encoding="utf-8",
    )
    frames_dir = tmp_path / "frames"
    (frames_dir / "clip1").mkdir(parents=True)
    for t in (0, 2, 4):
        (frames_dir / "clip1" / f"{t}.jpg").write_bytes(b"\xff\xd8\xff\xe0jpeg")

    stub = StubProvider(
        [
            {"stage": "CALM", "confidence": 0.9, "notes": "calm"},
            {"stage": "STEAMING", "confidence": 0.85, "notes": "steam"},
        ]
    )
    monkeypatch.setattr("eval.eval.build_provider", lambda _settings: stub)
    monkeypatch.setenv("MODEL_API_KEY", "k")
    monkeypatch.setenv("MODEL_NAME", "gemini-test")
    monkeypatch.setenv("MODEL_PROVIDER", "gemini")

    rc = eval_main(
        ["--labels", str(labels_csv), "--frames-dir", str(frames_dir), "--limit", "2"]
    )
    out = capsys.readouterr().out
    assert rc == 0
    assert "Overall accuracy: 100.00% (2/2)" in out
    assert "MILK:CALM" in out
    assert "MILK:STEAMING" in out
    assert "MILK:RISING" not in out


def test_eval_main_retries_429_resizes_and_writes_json_out(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    labels_csv = tmp_path / "labels.csv"
    labels_csv.write_text(
        "clip,tSec,mode,trueStage\n"
        "clip1,0,MILK,CALM\n"
        "clip1,2,MILK,STEAMING\n",
        encoding="utf-8",
    )
    frames_dir = tmp_path / "frames"
    (frames_dir / "clip1").mkdir(parents=True)
    for t in (0, 2):
        (frames_dir / "clip1" / f"{t}.jpg").write_bytes(b"\xff\xd8\xff\xe0orig")

    resized_calls: list[tuple[str, int]] = []

    def fake_resize(path: Path, width: int) -> bytes:
        resized_calls.append((path.name, width))
        return b"\xff\xd8\xff\xe0resized"

    stub = StubProvider(
        [
            ProviderCallError("gemini API returned HTTP 429"),
            {"stage": "CALM", "confidence": 0.9, "notes": "calm"},
            {"stage": "STEAMING", "confidence": 0.85, "notes": "steam"},
        ]
    )

    async def no_sleep(_sec: float) -> None:
        return None

    monkeypatch.setattr("eval.eval._resize_jpeg_max_width", fake_resize)
    monkeypatch.setattr("eval.eval.asyncio.sleep", no_sleep)
    monkeypatch.setattr("eval.eval.build_provider", lambda _settings: stub)
    monkeypatch.setenv("MODEL_API_KEY", "k")
    monkeypatch.setenv("MODEL_NAME", "gemini-test")
    monkeypatch.setenv("MODEL_PROVIDER", "gemini")

    json_out = tmp_path / "out" / "report.json"
    rc = eval_main(
        [
            "--labels",
            str(labels_csv),
            "--frames-dir",
            str(frames_dir),
            "--max-width",
            "640",
            "--delay",
            "3.0",
            "--max-retries",
            "3",
            "--json-out",
            str(json_out),
        ]
    )
    assert rc == 0
    assert resized_calls == [("0.jpg", 640), ("2.jpg", 640)]
    report = json.loads(json_out.read_text(encoding="utf-8"))
    assert report["maxWidth"] == 640
    assert report["delaySeconds"] == 3.0
    assert report["maxRetries429"] == 3
    assert report["totalRows"] == 2
    assert report["metrics"]["correct"] == 2
    assert report["apiErrors"] == []
    assert len(report["records"]) == 2
