import { useCallback, useEffect, useRef, useState } from "react";
import { WHISTLE_CONFIG } from "../config/whistle.js";

const MIC_DENIED_MESSAGE =
  "Pehredaar needs the microphone to hear the pressure cooker whistle. Allow microphone access for this site in your browser settings, then try again.";

/**
 * Pressure-cooker whistle detector, entirely in the browser.
 * Band energy in 1500-5000 Hz is compared with the ambient baseline measured
 * over the first 10 s; a whistle is 600 ms above mean + 4 x std, then 3 s of
 * cooldown. All tuning lives in src/config/whistle.js.
 */
export function useWhistleDetector({ enabled = false, onWhistle } = {}) {
  const [status, setStatus] = useState("idle"); // idle | starting | listening | denied | error
  const [error, setError] = useState(null);
  const [baselineProgress, setBaselineProgress] = useState(0);
  const [level, setLevel] = useState(0);
  const [detections, setDetections] = useState(0);

  const onWhistleRef = useRef(onWhistle);
  const audioRef = useRef(null);
  const attemptRef = useRef(0);

  useEffect(() => {
    onWhistleRef.current = onWhistle;
  }, [onWhistle]);

  const stop = useCallback(() => {
    attemptRef.current += 1;
    const audio = audioRef.current;
    audioRef.current = null;
    if (!audio) return;
    clearInterval(audio.timer);
    audio.stream?.getTracks().forEach((track) => track.stop());
    audio.context?.close?.().catch(() => {});
    setStatus("idle");
    setLevel(0);
  }, []);

  const start = useCallback(async () => {
    if (audioRef.current) return;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !AudioContextClass) {
      setStatus("error");
      setError(
        "This browser cannot listen to the microphone. Use Chrome or Safari over HTTPS.",
      );
      return;
    }

    const attempt = attemptRef.current + 1;
    attemptRef.current = attempt;
    setStatus("starting");
    setError(null);
    setBaselineProgress(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      if (attempt !== attemptRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const context = new AudioContextClass();
      if (context.state === "suspended") await context.resume();

      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = WHISTLE_CONFIG.FFT_SIZE;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);

      const audio = {
        context,
        analyser,
        source,
        stream,
        bins: new Float32Array(analyser.frequencyBinCount),
        startedAt: performance.now(),
        baseline: [],
        mean: 0,
        std: 0,
        ready: false,
        aboveSince: null,
        cooldownUntil: 0,
        detections: 0,
        timer: null,
      };

      const sample = () => {
        analyser.getFloatFrequencyData(audio.bins);
        const hzPerBin = context.sampleRate / analyser.fftSize;
        const fromBin = Math.max(
          0,
          Math.floor(WHISTLE_CONFIG.BAND_MIN_HZ / hzPerBin),
        );
        const toBin = Math.min(
          audio.bins.length - 1,
          Math.ceil(WHISTLE_CONFIG.BAND_MAX_HZ / hzPerBin),
        );

        let sum = 0;
        let count = 0;
        for (let bin = fromBin; bin <= toBin; bin += 1) {
          const db = audio.bins[bin];
          if (Number.isFinite(db)) {
            sum += db;
            count += 1;
          }
        }
        if (count === 0) return;

        const bandDb = sum / count;
        const now = performance.now();

        if (!audio.ready) {
          audio.baseline.push(bandDb);
          setBaselineProgress(
            Math.min(1, (now - audio.startedAt) / WHISTLE_CONFIG.BASELINE_MS),
          );

          if (
            now - audio.startedAt >= WHISTLE_CONFIG.BASELINE_MS &&
            audio.baseline.length > 4
          ) {
            const mean =
              audio.baseline.reduce((total, value) => total + value, 0) /
              audio.baseline.length;
            const variance =
              audio.baseline.reduce(
                (total, value) => total + (value - mean) ** 2,
                0,
              ) / audio.baseline.length;
            audio.mean = mean;
            // 1 dB floor: a dead silent room must not turn the threshold into 0.
            audio.std = Math.max(Math.sqrt(variance), 1);
            audio.ready = true;
            setBaselineProgress(1);
          }
          return;
        }

        const threshold =
          audio.mean + WHISTLE_CONFIG.SIGMA_MULTIPLIER * audio.std;
        const span = Math.max(audio.std * WHISTLE_CONFIG.SIGMA_MULTIPLIER, 1);
        setLevel(Math.max(0, Math.min(1, (bandDb - audio.mean) / span)));

        if (now < audio.cooldownUntil) {
          audio.aboveSince = null;
          return;
        }

        if (bandDb > threshold) {
          if (audio.aboveSince === null) {
            audio.aboveSince = now;
          } else if (now - audio.aboveSince >= WHISTLE_CONFIG.MIN_DURATION_MS) {
            audio.aboveSince = null;
            audio.cooldownUntil = now + WHISTLE_CONFIG.COOLDOWN_MS;
            audio.detections += 1;
            setDetections(audio.detections);
            onWhistleRef.current?.(audio.detections);
          }
        } else {
          audio.aboveSince = null;
        }
      };

      audio.timer = setInterval(sample, WHISTLE_CONFIG.SAMPLE_INTERVAL_MS);
      audioRef.current = audio;
      setStatus("listening");
    } catch (err) {
      const name = err?.name;
      if (name === "NotAllowedError" || name === "SecurityError") {
        setStatus("denied");
        setError(MIC_DENIED_MESSAGE);
      } else if (name === "NotFoundError") {
        setStatus("error");
        setError(
          "No microphone found on this device. Connect a microphone and try again.",
        );
      } else {
        setStatus("error");
        setError(err?.message || "Could not start the microphone.");
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    start();
    return () => stop();
  }, [enabled, start, stop]);

  return {
    status,
    error,
    level,
    baselineProgress,
    baselineReady: baselineProgress >= 1,
    detections,
    retry: start,
  };
}
