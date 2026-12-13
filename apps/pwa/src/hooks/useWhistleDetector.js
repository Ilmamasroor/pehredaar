import { useCallback, useEffect, useRef, useState } from "react";
import { WHISTLE_CONFIG } from "../config/whistle.js";
import { createWhistleDetector } from "../shared/whistle-detector.js";

const MIC_DENIED_MESSAGE =
  "Pehredaar needs the microphone to hear the pressure cooker whistle. Allow microphone access for this site in your browser settings, then try again.";

/**
 * Pressure-cooker whistle detector, entirely in the browser.
 * This hook owns the microphone; src/shared/whistle-detector.js decides what is
 * a whistle. All tuning lives in src/config/whistle.js.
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
        detector: createWhistleDetector(),
        detections: 0,
        timer: null,
      };

      const sample = () => {
        analyser.getFloatFrequencyData(audio.bins);
        const result = audio.detector.push(
          audio.bins,
          context.sampleRate,
          performance.now(),
        );
        setBaselineProgress(result.progress);
        // 5% steps: the meter does not need a render for every sample.
        setLevel(Math.round(result.level * 20) / 20);
        if (result.whistle) {
          audio.detections += 1;
          setDetections(audio.detections);
          onWhistleRef.current?.(audio.detections);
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
