import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppBar from "../components/AppBar.jsx";
import Banner from "../components/Banner.jsx";
import Button from "../components/Button.jsx";
import KnobDial from "../components/KnobDial.jsx";
import Skeleton, { SkeletonCard } from "../components/Skeleton.jsx";
import { useStoveStatus } from "../hooks/useStoveStatus.js";
import {
  formatAngle,
  formatDistance,
  formatTemperature,
} from "../shared/format.js";

export default function Calibrate() {
  const navigate = useNavigate();
  const { stove, loading, error, knobAngle, reload } = useStoveStatus();

  const [angle, setAngle] = useState(null);

  useEffect(() => {
    if (typeof knobAngle === "number") setAngle(knobAngle);
  }, [knobAngle]);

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

      <Banner tone="info" title="Calibration comes in Round 2">
        The knob cannot be moved from the app yet. The saved values below are
        what the stove reported.
      </Banner>

      {loading && !stove ? (
        <SkeletonCard lines={3} height={240} />
      ) : (
        <>
          <section className="card card--center">
            <p className="card__label">Live knob angle</p>
            <KnobDial angle={angle} />
            <p className="card__meta">0-180 degrees, straight from the stove</p>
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
        </>
      )}
    </div>
  );
}
