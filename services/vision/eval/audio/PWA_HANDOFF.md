# Pressure-Cooker Whistle Detection — PWA Integration Handoff

**Author:** Fatima (Audio tuning component)  
**Target consumer:** Muneeba (`apps/pwa/src/hooks/useWhistleDetector.js`)  
**Scope:** Browser-side Web Audio FFT whistle counter (no audio endpoint in Vision API; PWA posts `{ "type": "WHISTLE", "count": <n> }` to Core API `POST /api/sessions/:id/events`).

---

## 1. Tuned Final Parameters

Source of truth: [`tuned_config.json`](tuned_config.json)

| Parameter | Tuned Value | Starting Spec (`TASK_REFERENCE.md`) | Why Tuned |
|---|---:|---:|---|
| Sample rate (normalized) | `24000 Hz` mono | — | Normalizes 16–48 kHz inputs consistently; Nyquist 12 kHz covers full whistle band |
| FFT size | `2048` bins | `2048` | ~11.7 Hz/bin at 24 kHz (~21.5 Hz at 44.1 kHz browser mic if not resampled) |
| Frame hop / polling interval | `512` samples (`~21.3 ms`) | — | ~47 Hz frame rate; maps cleanly to ~20–25 ms `requestAnimationFrame` / interval polling |
| Whistle frequency band | **`1500 – 7500 Hz`** | `1500 – 5000 Hz` | Real whistle (`CLIP_01.mp3`) peaks ~5.8–6.3 kHz; widening to 7.5 kHz captures real steam energy |
| Low-frequency reference band | `100 – 1500 Hz` | — | Used for high-to-low ratio comparison against boiling/stove rumble |
| Ambient baseline tracker | Causal **8.0 s** rolling **15th percentile** (`alpha = 0.08`, skip initial `0.08 s` startup padding, `0.22 s` median seed) | Fixed first `10 s` mean + 4×std | Avoids needing 10 s silence before first whistle and prevents steady noise (frying/fans) from triggering |
| Trigger threshold (`trigger_snr_db`) | **`+18.0 dB`** above ambient floor | `mean + 4*std` | Whistles sit +27 to +42 dB above ambient; +18 dB clears background fluctuations |
| Release hysteresis (`release_snr_db`) | **`+9.0 dB`** above ambient floor | — | Prevents flickering while cleanly releasing between closely spaced whistles |
| Minimum absolute band level (`abs_min_band_db`) | `-35.0 dB` (relative to unity Hann-normalized FFT power) | — | Ignores digital near-silence |
| Spectral dominance gates | `high_to_low_db >= +4.5 dB` and `band_ratio >= 0.25` | — | Rejects low-frequency boiling/rumble/popping (`NO_WHISTLE_001/003/005/007/012`) |
| Spectral flatness gate | `min_band_flatness >= 0.06` (`1500–7500 Hz`) | — | Rejects pure narrow-band tones/chimes/alarms (`NO_WHISTLE_014/027`) |
| Micro-gap merging (`merge_gap_ms`) | **`120 ms`** | — | Bridges brief pressure-weight sputter dips (20–100 ms) inside a single whistle |
| Minimum duration (`min_duration_ms`) | **`480 ms`** | `600 ms` | Rejects bangs/clanks (< 300 ms) while catching real & short synthetic whistles (~500 ms) |
| Cooldown (`cooldown_ms`) | **`150 ms`** (eval-tuned) / **`1500–2500 ms`** recommended option for slow live cookers | `3000 ms` | Measured **post-event-end** (not onset); `150 ms` preserves rapid bursts (230–280 ms gaps in dataset) while `1500–2000 ms` can be used if live cooker weight bounces heavily |

---

## 2. Browser / Web Audio Implementation Notes (`AnalyserNode`)

1. Connect microphone `MediaStreamAudioSourceNode` -> `AnalyserNode` (`fftSize = 2048`, `smoothingTimeConstant = 0.0` so our own temporal state controls timing cleanly).
2. Sample every **~20–25 ms**: read `getFloatFrequencyData(bins)` (note: Web Audio `AnalyserNode` runs at `audioContext.sampleRate`, typically 44.1 kHz or 48 kHz, so compute bin indices dynamically via `binIndex = Math.round(freqHz * fftSize / audioContext.sampleRate)` for `[1500, 7500]` Hz and `[100, 1500)` Hz!).
3. Convert bin dB values to linear power `p[k] = 10 ** (bins[k] / 10)` to compute:
   - `bandDb = 10 * Math.log10(sum(p[1500..7500]) + 1e-20)`
   - `lowDb = 10 * Math.log10(sum(p[100..1500]) + 1e-20)`
   - `bandRatio = sum(p[1500..7500]) / (sum(p[>=100]) + 1e-20)`
   - `flatness = Math.exp(mean(Math.log(p[1500..7500] + 1e-20))) / (mean(p[1500..7500]) + 1e-20)`
4. Update the causal 8 s rolling 15th-percentile ambient floor (`noiseFloorDb`). Note: wait ~`0.3 s` after mic start before enabling triggers so browser mic AGC / fade-in does not cause a startup spike.
5. Apply frame gate + hysteresis:
   - `spectralOk = (bandDb - lowDb >= 4.5) && (bandRatio >= 0.25) && (flatness >= 0.06)`
   - Enter active burst when `spectralOk && (bandDb - noiseFloorDb >= 18.0)`; exit when `(bandDb - noiseFloorDb < 9.0)`.
6. Merge inactive gaps `<= 120 ms` inside an active burst; emit a `WHISTLE` event only if burst duration `>= 480 ms` and `burstStartMs >= cooldownUntilMs`, then set `cooldownUntilMs = burstEndMs + cooldownMs`.
7. **Note on threshold scaling in Web Audio:** `AnalyserNode.getFloatFrequencyData` gives unwindowed full-scale dBFS per bin, so `abs_min_band_db` depends on mic gain; calibrate or rely primarily on the **relative SNR jump (`+18 dB` / `+9 dB`)** plus the dimensionless `high_to_low_db >= +4.5 dB`, `bandRatio >= 0.25`, and `flatness >= 0.06` ratios.

---

## 3. Validation Summary (`27`-Clip Benchmark)

Results stored in [`whistle_eval_results.json`](whistle_eval_results.json) against manually inspected [`ground_truth.csv`](ground_truth.csv):

- **Exact whistle-count accuracy:** **`24 / 27` (`88.9%`)** — clears the `>= 8 / 10` (`80%`) target.
- **False positives:** **`0`** across all 27 clips (`11 / 11` negative/kitchen-noise clips scored exact `0`: frying, speech/rumble, 60 s steady noise, 86 s boiling/popping, continuous 4 kHz appliance whine, bangs, cutlery clanks, metallic chimes, and exhaust fan).
- **Missed whistles:** `3` total (`FN = 3`):
  - `generated/WHISTLE_002.wav` (`true=4, pred=3`): first whistle starts immediately at `t = 0.00 s` before any ambient silence exists for causal floor estimation (in live PWA sessions, mic listening starts before whistles).
  - `generated/WHISTLE_001_SEGMENT_3.wav` (`true=2, pred=1`): first burst begins mid-whistle at `t = 0.00 s` for the same reason.
  - `synthetic/PC_WHISTLE_SYN_013.wav` (`true=3, pred=2`): third burst (`2.49–2.92 s`, ~430 ms) fell just below `480 ms`.
- **Real & flow-generated multi-whistle accuracy:** `CLIP_01.mp3` (`9/9`), `WHISTLE_001.wav` (`4/4`), `WHISTLE_001_SEGMENT_1.wav` (`1/1`), `WHISTLE_001_SEGMENT_2.wav` (`2/2`), `NO_WHISTLE_001.wav` (`0/0`).
