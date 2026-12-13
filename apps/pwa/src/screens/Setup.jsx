import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import AppBar from "../components/AppBar.jsx";
import Banner from "../components/Banner.jsx";
import Button from "../components/Button.jsx";
import CameraView from "../components/CameraView.jsx";
import Stepper from "../components/Stepper.jsx";
import * as api from "../api/rest-client.js";
import { useCamera } from "../hooks/useCamera.js";
import { enablePush } from "../hooks/usePush.js";
import { useStoveStatus } from "../hooks/useStoveStatus.js";
import { AUTO_OFF_MODES, FRAME_MODES, MODE } from "../shared/constants.js";
import { MODE_LABEL } from "../shared/labels.js";

const MODE_VALUES = Object.values(MODE);
const DEFAULT_WHISTLES = 3;
const DEFAULT_MINUTES = 10;

const GUIDE_COPY = {
  [MODE.MILK]:
    "Keep the whole pot inside the box so the rise near the rim is visible.",
  [MODE.ONION]:
    "Keep the pan inside the box so the colour of the onions is visible.",
  [MODE.MASALA]:
    "Keep the pan inside the box so the oil on the masala is visible.",
};

export default function Setup() {
  const { mode } = useParams();
  const navigate = useNavigate();
  const { stoveId, online } = useStoveStatus();
  const [whistles, setWhistles] = useState(DEFAULT_WHISTLES);
  const [minutes, setMinutes] = useState(DEFAULT_MINUTES);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(null);

  const isKnownMode = MODE_VALUES.includes(mode);
  const needsCamera = FRAME_MODES.includes(mode);
  const autoOff = AUTO_OFF_MODES.includes(mode);
  const autoOffBlocked = autoOff && online === false;
  const camera = useCamera({ enabled: isKnownMode && needsCamera });

  if (!isKnownMode) return <Navigate to="/mode" replace />;

  const handleStart = async () => {
    setStarting(true);
    setError(null);
    // This tap is the only user gesture we get: ask for notifications here and
    // register push. A refusal is fine - push never blocks cooking.
    enablePush();
    try {
      const created = await api.createSession({
        stoveId,
        mode,
        ...(mode === MODE.PRESSURE_COOKER ? { targetWhistles: whistles } : {}),
        ...(mode === MODE.SIMMER ? { timerMin: minutes } : {}),
      });
      navigate(`/session/${created.sessionId}/watch`, { replace: true });
    } catch (err) {
      setError(err.message);
      setStarting(false);
    }
  };

  return (
    <div className="screen">
      <AppBar
        title={MODE_LABEL[mode]}
        subtitle="Setup"
        onBack={() => navigate("/mode")}
      />

      {autoOffBlocked ? (
        <Banner tone="warning" title="Auto-off is unavailable">
          The stove device is offline, so this mode cannot turn the gas off.
          Pick Onion or Masala, or wait for the device.
        </Banner>
      ) : null}

      {error ? (
        <Banner tone="error" title="Could not start">
          {error}
        </Banner>
      ) : null}

      {needsCamera ? (
        <section className="section">
          <div className="section__head">
            <h2 className="section__title">Frame the pot</h2>
            <span className="section__meta">Camera</span>
          </div>
          <CameraView
            videoRef={camera.videoRef}
            status={camera.status}
            error={camera.error}
            onRetry={camera.retry}
            note={GUIDE_COPY[mode]}
          />
        </section>
      ) : null}

      {mode === MODE.PRESSURE_COOKER ? (
        <section className="section">
          <Stepper
            id="whistles"
            label="Whistle target"
            hint="Gas turns off after this many whistles"
            value={whistles}
            min={1}
            max={10}
            unit="whistles"
            onChange={setWhistles}
          />
          <p className="hint">
            The microphone listens for whistles. Allow it when your browser
            asks.
          </p>
        </section>
      ) : null}

      {mode === MODE.SIMMER ? (
        <section className="section">
          <Stepper
            id="minutes"
            label="Timer"
            hint="Auto-off when the timer ends"
            value={minutes}
            min={1}
            max={60}
            unit="min"
            onChange={setMinutes}
          />
        </section>
      ) : null}

      <section className="section">
        <div className="card card--row">
          <div>
            <p className="card__label">Auto-off</p>
            <p className="card__value">
              {autoOff ? "On" : "Not for this mode"}
            </p>
          </div>
          <span className={`pill ${autoOff ? "pill--on" : ""}`}>
            {autoOff ? "Gas off" : "Alerts only"}
          </span>
        </div>
        <p className="hint">
          Pehredaar sends the camera frames and whistle counts. The server
          decides when to turn the gas down or off.
        </p>
      </section>

      <div className="screen__footer">
        <Button
          size="lg"
          full
          onClick={handleStart}
          disabled={starting || autoOffBlocked}
        >
          {starting ? "Starting..." : "Start cooking"}
        </Button>
      </div>
    </div>
  );
}
