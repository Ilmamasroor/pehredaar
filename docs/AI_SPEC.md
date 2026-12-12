# AI and detection spec

Owner: Fatima. The Vision service only reports what it sees; the Core API's rules engine alone decides whether to alert or turn the gas off. **Every number here is a starting value** — tune it on recorded clips and update this file in the same PR.

## Model

| | |
|---|---|
| Main model | Gemini vision (free tier) — _confirm at CP1_ |
| Backup | Groq-hosted vision model (free tier limits may drop from 14 Dec) |
| Requests per minute allowed | _fill at CP1_ |
| Average response time | _fill at CP1_ |

On the free tier, Google may use what we send to improve its products: point the camera at the pan only, never at faces.

## Frames

- Crop to the framing box, scale to 640 px wide, JPEG quality 0.7.
- The Core API sends the last 3 stages as `history`.
- Timeout 8 s → skip the frame, log `VISION_TIMEOUT`. After 3 in a row, the PWA shows a banner.

| Mode | Frame every | Rough calls per session |
|---|---|---|
| Milk (~10 min) | 10 s; 2 s once `RISING` | 100–150 |
| Onion / masala (~15 min) | 10 s | ~90 |
| Pressure cooker | none (whistles counted in the browser) | 0 |
| Simmer | none (timer) | 0 |

Use one Google project for the deployed app and another for testing, so testing never eats the demo's quota.

## Output (strict)

```json
{ "stage": "NEAR_RIM", "confidence": 0.82, "notes": "foam 1 cm below rim" }
```

`stage` must be one of the mode's stages, or `SMOKE`, `NO_PAN`, `UNKNOWN`. Anything else or invalid JSON → `UNKNOWN`, confidence 0.

| Mode | Stages |
|---|---|
| MILK | `CALM`, `STEAMING`, `RISING`, `NEAR_RIM` |
| ONION | `RAW`, `TRANSLUCENT`, `GOLDEN`, `BROWN`, `BURNT` |
| MASALA | `RAW`, `COOKING`, `OIL_SEPARATING` |
| any | `SMOKE`, `NO_PAN`, `UNKNOWN` |

## Prompt template

Kept in `services/vision/app/prompts/` (one file per block).

```
SYSTEM: You watch a cooking pot on an Indian gas stove from above.
Return only JSON: {"stage": <one allowed value>, "confidence": <0-1>, "notes": <max 10 words>}.
If you cannot see a pot, return NO_PAN. If you see smoke or blackening, return SMOKE.
If unsure, return UNKNOWN. Never return any other value.

MODE MILK: allowed CALM, STEAMING, RISING, NEAR_RIM.
RISING = foam visibly climbing. NEAR_RIM = foam within about 2 cm of the rim.

MODE ONION: allowed RAW, TRANSLUCENT, GOLDEN, BROWN, BURNT.
Judge the colour of most of the onion pieces, not the edges.

MODE MASALA: allowed RAW, COOKING, OIL_SEPARATING.
OIL_SEPARATING = a shiny ring of oil visible at the edges of the masala.

Recent stages (oldest first): {history}
```

## Decision thresholds (used by the rules engine)

| Mode | Condition | Action |
|---|---|---|
| MILK | `NEAR_RIM` ≥ 0.70, 2 frames in a row | gas OFF + red alert |
| ONION | `GOLDEN` ≥ 0.65, 2 in a row | amber alert |
| ONION | `BROWN` ≥ 0.65, 1 frame | amber alert |
| MASALA | `OIL_SEPARATING` ≥ 0.65, 2 in a row | amber alert |
| Any | `SMOKE` ≥ 0.60, 2 in a row | gas OFF + red alert |
| Any | `NO_PAN` 3 in a row | amber "Is the pot on the stove?" |

After "Not yet": no repeat of that stage for 60 s. After "Wrong": 120 s, and the frame goes to `corrections`.

## Whistle detection (browser)

| Parameter | Starting value |
|---|---|
| FFT size | 2048 |
| Frequency band | 1,500–5,000 Hz |
| Ambient baseline | first 10 s of the session |
| Trigger | band energy > baseline mean + 4 × std dev |
| Minimum duration | 600 ms |
| Cooldown | 3,000 ms |

## Evaluation

1. Record at least 5 clips each of milk, onion, masala and pressure cooker, in two kitchens if possible.
2. Extract a frame every 2 s; label in `services/vision/eval/labels.csv` (`clip,tSec,mode,trueStage`).
3. Run `eval.py`: accuracy per stage and confusion between neighbouring stages.
4. Targets: every milk clip alerts before the rim; whistle count exact on ≥ 8 of 10 clips.

## Results

_Fill in after evaluation. Report the real numbers, even if they miss the targets._

| Mode | Frames | Accuracy | Notes |
|---|---|---|---|
| Milk | | | |
| Onion | | | |
| Masala | | | |
| Whistles | | | |
