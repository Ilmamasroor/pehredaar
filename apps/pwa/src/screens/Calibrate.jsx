import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppBar from "../components/AppBar.jsx";
import Banner from "../components/Banner.jsx";
import Button from "../components/Button.jsx";
import KnobDial from "../components/KnobDial.jsx";
import Skeleton, { SkeletonCard } from "../components/Skeleton.jsx";
import * as api from "../api/rest-client.js";
import { useStoveStatus } from "../hooks/useStoveStatus.js";
import {
  formatAngle,
  formatDistance,
  formatTemperature,
} from "../shared/format.js";

/** POST /nudge accepts -10 to 10 degrees; one tap moves this much. */
const NUDGE_STEP = 5;

export default function Calibrate() {
  const navigate = useNavigate();
  const {
    stoveId,
    stove,
    online,
    loading,
    error,
    knobAngle,
    reload,
    setStove,
  } = useStoveStatus();

  const [angle, setAngle] = useState(null);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    if (typeof knobAngle === "number") setAngle(knobAngle);
  }, [knobAngle]);

  const nudge = async (deltaDeg) => {
    setBusy(deltaDeg < 0 ? "minus" : "plus");
    setActionError(null);
    setSaved(null);
    try {
      const result = await api.nudgeKnob(stoveId, deltaDeg);
      if (typeof result?.knobAngle === "number") setAngle(result.knobAngle);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const save = async (key, patch) => {
    setBusy(key);
    setActionError(null);
    setSaved(null);
    try {
      const nextStove = await api.saveStoveConfig(stoveId, patch);
      if (nextStove) setStove(nextStove);
      setSaved(key);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const offline = online === false;

  return (
    <div className="screen">
      <AppBar
        title="Calibrate"
        subtitle={stove?.name ?? "Stove"}
        onBack={() => navigate("/")}
      />

      {error ? (
        <Banner
          tone="error"
          title="Could not read the stove"
          action={
            <Button variant="ghost" size="sm" onClick={reload}>
              Retry
            </Button>
          }
        >
          {error.message}
        </Banner>
      ) : null}

      {actionError ? (
        <Banner tone="error" title="Not saved">
          {actionError}
        </Banner>
      ) : null}

      {saved ? (
        <Banner tone="success" title="Saved">
          {saved === "off"
            ? `OFF is now ${formatAngle(angle)}.`
            : `LOW is now ${formatAngle(angle)}.`}
        </Banner>
      ) : null}

      {loading && !stove ? (
        <SkeletonCard lines={3} height={240} />
      ) : (
        <>
          <section className="card card--center">
            <p className="card__label">Live knob angle</p>
            <KnobDial angle={angle} />
            <p className="card__meta">0-180 degrees, straight from the stove</p>
          </section>

          <section className="section">
            <div className="section__head">
              <h2 className="section__title">Nudge the knob</h2>
              <span className="section__meta">{NUDGE_STEP}° per tap</span>
            </div>
            <div className="nudge">
              <button
                type="button"
                className="nudge__btn"
                onClick={() => nudge(-NUDGE_STEP)}
                disabled={offline || busy !== null}
                aria-label={`Nudge minus ${NUDGE_STEP} degrees`}
              >
                <span className="nudge__sign">−</span>
                <span className="nudge__value">{NUDGE_STEP}°</span>
              </button>
              <button
                type="button"
                className="nudge__btn"
                onClick={() => nudge(NUDGE_STEP)}
                disabled={offline || busy !== null}
                aria-label={`Nudge plus ${NUDGE_STEP} degrees`}
              >
                <span className="nudge__sign">+</span>
                <span className="nudge__value">{NUDGE_STEP}°</span>
              </button>
            </div>
            <p className="hint">
              {offline
                ? "The stove device is offline, so the knob cannot move right now."
                : "Move the knob until it matches the marks on your stove, then save."}
            </p>
          </section>

          <section className="section">
            <Button
              variant="secondary"
              full
              onClick={() => save("off", { offAngle: angle })}
              disabled={angle === null || busy !== null}
            >
              Save as OFF
            </Button>
            <Button
              variant="secondary"
              full
              onClick={() => save("low", { lowAngle: angle })}
              disabled={angle === null || busy !== null}
            >
              Save as LOW
            </Button>
          </section>

          <section className="card">
            <p className="card__label">Saved calibration</p>
            <div className="kv">
              <span>OFF</span>
              <span>{formatAngle(stove?.offAngle)}</span>
            </div>
            <div className="kv">
              <span>LOW</span>
              <span>{formatAngle(stove?.lowAngle)}</span>
            </div>
            <div className="kv">
              <span>Rim</span>
              <span>{formatDistance(stove?.rimMm)}</span>
            </div>
            <div className="kv">
              <span>Max temp</span>
              <span>{formatTemperature(stove?.maxTempC)}</span>
            </div>
          </section>

          <p className="footnote">
            Calibration only works when no session is running.
          </p>
        </>
      )}
    </div>
  );
}
