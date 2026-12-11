import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import AppBar from "../components/AppBar.jsx";
import Banner from "../components/Banner.jsx";
import Button from "../components/Button.jsx";
import CameraView from "../components/CameraView.jsx";
import KnobDial from "../components/KnobDial.jsx";
import Meter from "../components/Meter.jsx";
import PermissionNotice from "../components/PermissionNotice.jsx";
import Skeleton, { SkeletonCard } from "../components/Skeleton.jsx";
import StageChip from "../components/StageChip.jsx";
import StatusDot from "../components/StatusDot.jsx";
import * as api from "../api/rest-client.js";
import { CAMERA_CONFIG } from "../config/camera.js";
import { useCamera } from "../hooks/useCamera.js";
import { useSession } from "../hooks/useSession.js";
import { useStoveStatus } from "../hooks/useStoveStatus.js";
import { useWhistleDetector } from "../hooks/useWhistleDetector.js";
import {
  ERROR_CODE,
  FRAME_MODES,
  MODE,
  STAGE,
  TERMINAL_STATES,
} from "../shared/constants.js";
import { MODE_LABEL, STATE_LABEL } from "../shared/labels.js";
import {
  elapsedMs,
  formatClock,
  formatDistance,
  formatISTTime,
  formatTemperature,
} from "../shared/format.js";

export default function LiveSession() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    online,
    knobAngle: statusKnobAngle,
    lastTelemetry,
  } = useStoveStatus();

  const {
    session,
    state,
    knobAngle,
    telemetry,
    alert,
    connected,
    whistleCount,
    loading,
    error,
    actionError,
    clearActionError,
    applyState,
    registerWhistle,
    stop,
    reload,
  } = useSession(id);

  const mode = session?.mode ?? null;
  const needsCamera = FRAME_MODES.includes(mode);
  const isCooker = mode === MODE.PRESSURE_COOKER;

  const [now, setNow] = useState(() => Date.now());
  const [stage, setStage] = useState(null);
  const [confidence, setConfidence] = useState(null);
  const [visionTimeouts, setVisionTimeouts] = useState(0);
  const [frameError, setFrameError] = useState(null);
  const [stopping, setStopping] = useState(false);
  const stageRef = useRef(null);

  const camera = useCamera({ enabled: needsCamera });
  const { status: cameraStatus, captureFrame } = camera;
  const whistle = useWhistleDetector({
    enabled: isCooker,
    onWhistle: registerWhistle,
  });
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // The server decides when the session is over; the PWA only follows.
  // An alert that is already on screen wins: the cook answers it first.
  useEffect(() => {
    if (alert?.alertId) return;
    if (state && TERMINAL_STATES.includes(state)) {
      navigate(`/session/${id}/summary`, { replace: true });
    }
  }, [state, alert, id, navigate]);

  useEffect(() => {
    if (alert?.alertId) {
      navigate(`/session/${id}/alert/${alert.alertId}`, { state: { alert } });
    }
  }, [alert, id, navigate]);

  // Camera loop: crop to the framing box, 640 px wide JPEG 0.7.
  // 10 s apart, 2 s while a MILK pot is RISING. No frames for pressure cooker or simmer.
  useEffect(() => {
    if (!needsCamera || !session || cameraStatus !== "ready") return undefined;

    let cancelled = false;
    let timer = null;

    const nextInterval = (currentStage) =>
      mode === MODE.MILK && currentStage === STAGE.MILK.RISING
        ? CAMERA_CONFIG.RISING_INTERVAL_MS
        : CAMERA_CONFIG.INTERVAL_MS;

    const schedule = (delay) => {
      if (!cancelled) timer = setTimeout(tick, delay);
    };

    const tick = async () => {
      if (cancelled) return;
      try {
        const frame = await captureFrame();
        if (cancelled) return;
        if (!frame) {
          schedule(CAMERA_CONFIG.INTERVAL_MS);
          return;
        }

        const result = await api.postFrame(id, frame);
        if (cancelled) return;

        stageRef.current = result?.stage ?? null;
        setStage(result?.stage ?? null);
        setConfidence(
          typeof result?.confidence === "number" ? result.confidence : null,
        );
        setVisionTimeouts(0);
        setFrameError(null);
        if (result?.state) applyState(result.state);

        schedule(nextInterval(result?.stage));
      } catch (err) {
        if (cancelled) return;
        if (err?.code === ERROR_CODE.VISION_TIMEOUT) {
          setVisionTimeouts((count) => count + 1);
        } else {
          setFrameError(err?.message ?? "Could not send a frame.");
        }
        schedule(nextInterval(stageRef.current));
      }
    };

    schedule(CAMERA_CONFIG.INTERVAL_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [needsCamera, session, mode, cameraStatus, captureFrame, id, applyState]);

  const handleStop = useCallback(async () => {
    setStopping(true);
    await stop();
    setStopping(false);
  }, [stop]);

  const angle = knobAngle ?? statusKnobAngle;
  const duration = elapsedMs(session?.startedAt, null, now);
  const liveTelemetry = telemetry ?? lastTelemetry;
  const connectionLabel = connected ? "Live" : "Reconnecting";

  if (loading && !session) {
    return (
      <div className="screen">
        <AppBar
          title="Starting"
          subtitle="Live watch"
          onBack={() => navigate("/")}
        />
        <SkeletonCard lines={2} height={220} />
        <SkeletonCard lines={3} height={140} />
        <Skeleton width="100%" height={64} radius={18} />
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className="screen">
        <AppBar
          title="Session"
          subtitle="Live watch"
          onBack={() => navigate("/")}
        />
        <Banner
          tone="error"
          title="Could not load this session"
          action={
            <Button variant="ghost" size="sm" onClick={reload}>
              Retry
            </Button>
          }
        >
          {error}
        </Banner>
        <Button variant="secondary" full onClick={() => navigate("/")}>
          Back to Home
        </Button>
      </div>
    );
  }

  return (
    <div className="screen screen--live">
      <AppBar
        title={MODE_LABEL[mode] ?? "Session"}
        subtitle={STATE_LABEL[state] ?? "Live watch"}
        right={
          <StatusDot tone={connected ? "on" : "off"} label={connectionLabel} />
        }
      />


      {actionError ? (
        <Banner
          tone="error"
          title="Action failed"
          action={
            <Button variant="ghost" size="sm" onClick={clearActionError}>
              Dismiss
            </Button>
          }
        >
          {actionError}
        </Banner>
      ) : null}

      {frameError ? (
        <Banner tone="error" title="Frame not sent">
          {frameError}
        </Banner>
      ) : null}

      {visionTimeouts >= CAMERA_CONFIG.MAX_CONSECUTIVE_VISION_TIMEOUTS ? (
        <Banner tone="warning" title="Vision is timing out">
          {visionTimeouts} frames in a row did not come back. Alerts still work,
          but the stage on screen may be old.
        </Banner>
      ) : null}

      {online === false && !needsCamera ? (
        <Banner tone="warning" title="Device offline">
          Alerts still work. Auto-off won't, so keep an eye on the gas.
        </Banner>
      ) : null}

      {needsCamera ? (
        <CameraView
          videoRef={camera.videoRef}
          status={camera.status}
          error={camera.error}
          onRetry={camera.retry}
        />
      ) : null}

      {needsCamera ? <StageChip stage={stage} confidence={confidence} /> : null}

      <div className="grid-2">
        <div className="card card--knob">
          <p className="card__label">Knob</p>
          <KnobDial angle={angle} />
          <p className="card__meta">
            {formatDistance(liveTelemetry?.distanceMm)} ·{" "}
            {formatTemperature(liveTelemetry?.tempC)}
          </p>
        </div>

        <div className="card">
          <p className="card__label">Session</p>
          <p className="timer">{formatClock(duration)}</p>
          <p className="card__meta">{formatISTTime(session?.startedAt)} IST</p>
        </div>
      </div>

      <div className="card">
        <div className="card__head">
          <p className="card__label">Whistles</p>
          <span className="pill">
            {isCooker
              ? `${whistleCount} / ${session?.targetWhistles ?? 1}`
              : whistleCount}
          </span>
        </div>

        {!isCooker ? (
          <p className="card__meta">
            Whistles are only counted in pressure cooker mode.
          </p>
        ) : whistle.status === "denied" || whistle.status === "error" ? (
          <PermissionNotice
            title="Microphone is blocked"
            message={whistle.error}
            onRetry={whistle.retry}
            retryLabel="Enable microphone"
          />
        ) : whistle.status === "starting" || whistle.status === "idle" ? (
          <div className="stack">
            <Skeleton width="55%" height={14} />
            <Skeleton width="100%" height={10} />
          </div>
        ) : (
          <Meter
            label={
              whistle.baselineReady ? "Whistle band" : "Learning kitchen noise"
            }
            value={
              whistle.baselineReady ? whistle.level : whistle.baselineProgress
            }
            hint={
              whistle.baselineReady
                ? "Listening for the pressure cooker whistle."
                : "Stay quiet for a few seconds while the baseline is measured."
            }
          />
        )}
      </div>

      <div className="screen__footer">
        <Button
          variant="danger"
          size="lg"
          full
          onClick={handleStop}
          disabled={stopping}
        >
          {stopping ? "Stopping..." : "Stop cooking"}
        </Button>
      </div>
    </div>
  );
}
