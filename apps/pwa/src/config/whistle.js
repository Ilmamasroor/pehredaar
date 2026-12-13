/**
 * Whistle detector tuning, in one place. Final values from Fatima's tuned
 * detector: services/vision/eval/audio/tuned_config.json and PWA_HANDOFF.md.
 */
export const WHISTLE_CONFIG = {
  /** AnalyserNode FFT size. */
  FFT_SIZE: 2048,
  /** How often the mic is sampled: 512 samples at 24 kHz is about 21 ms. */
  SAMPLE_INTERVAL_MS: 21,
  /** Band that a pressure-cooker whistle lives in, in Hz. */
  BAND_MIN_HZ: 1500,
  BAND_MAX_HZ: 7500,
  /** Low band used to reject boiling and stove rumble, in Hz. */
  LOW_MIN_HZ: 100,
  LOW_MAX_HZ: 1500,
  /** Top of the spectrum the tuning used (24 kHz audio). */
  TOTAL_MAX_HZ: 12_000,
  /** Rolling ambient floor: 15th percentile of the last 8 s. */
  BASELINE_WINDOW_MS: 8000,
  BASELINE_PERCENTILE: 15,
  BASELINE_ALPHA: 0.08,
  /** Ignore the first 80 ms, then seed the floor from the next 220 ms. */
  STARTUP_SKIP_MS: 80,
  WARMUP_MS: 220,
  /** Band level above the floor that starts and holds a whistle, in dB. */
  TRIGGER_SNR_DB: 18,
  RELEASE_SNR_DB: 9,
  /** Absolute and spectral gates. */
  ABS_MIN_BAND_DB: -35,
  MIN_HIGH_TO_LOW_DB: 4.5,
  MIN_ACTIVE_RATIO: 0.25,
  MIN_BAND_FLATNESS: 0.06,
  /** Dips up to this long stay inside one whistle. */
  MERGE_GAP_MS: 120,
  /** Anything shorter is a clank, not a whistle. */
  MIN_DURATION_MS: 480,
  /** Measured from the end of a whistle, not its start. */
  COOLDOWN_MS: 150,
};
