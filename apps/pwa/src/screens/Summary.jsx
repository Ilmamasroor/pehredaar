import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import AppBar from "../components/AppBar.jsx";
import Banner from "../components/Banner.jsx";
import Button from "../components/Button.jsx";
import Skeleton, { SkeletonCard } from "../components/Skeleton.jsx";
import Stat from "../components/Stat.jsx";
import * as api from "../api/rest-client.js";
import { playAlarm } from "../shared/alarm.js";
import { FAILED_MESSAGE } from "../shared/alert-messages.js";
import { SESSION_STATE } from "../shared/constants.js";
import { END_REASON_LABEL, MODE_LABEL, STATE_LABEL } from "../shared/labels.js";
import {
  elapsedMs,
  formatDuration,
  formatISTDay,
  formatISTTime,
} from "../shared/format.js";

export default function Summary() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const fromHistory = location.state?.from === "history";

  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getSession(id);
      setSession(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const failed = session?.state === SESSION_STATE.FAILED;

  // FAILED is the one state that must make a sound.
  useEffect(() => {
    if (failed) playAlarm();
  }, [failed]);

  const alertsRaised = (session?.events ?? []).filter(
    (event) => event.type === "ALERT",
  ).length;
  const duration = elapsedMs(session?.startedAt, session?.endedAt);
  // An end reason with no label falls back to the state, never to a blank.
  const endLabel =
    END_REASON_LABEL[session?.endReason] ??
    STATE_LABEL[session?.state] ??
    "Unknown";

  return (
    <div className="screen">
      <AppBar
        title="Summary"
        subtitle={session ? MODE_LABEL[session.mode] : "Session"}
        onBack={fromHistory ? () => navigate("/history") : undefined}
      />

      {loading && !session ? (
        <>
          <SkeletonCard lines={2} height={120} />
          <SkeletonCard lines={3} height={160} />
          <Skeleton width="100%" height={64} radius={18} />
        </>
      ) : error && !session ? (
        <Banner
          tone="error"
          title="Could not load the session"
          action={
            <Button variant="ghost" size="sm" onClick={load}>
              Retry
            </Button>
          }
        >
          {error}
        </Banner>
      ) : session ? (
        <>
          {failed ? (
            <section className="failed" role="alert">
              <p className="failed__label">Device failed</p>
              <p className="failed__message">{FAILED_MESSAGE}</p>
            </section>
          ) : null}

          <section className="summary-head">
            <p className="summary-head__eyebrow">Cooked</p>
            <h1 className="summary-head__mode">
              {MODE_LABEL[session.mode] ?? session.mode}
            </h1>
            <p className="summary-head__when">
              {formatISTDay(session.startedAt)} ·{" "}
              {formatISTTime(session.startedAt)} IST
            </p>
          </section>

          <div className="grid-2">
            <Stat label="Duration" value={formatDuration(duration)} />
            <Stat label="Alerts raised" value={String(alertsRaised)} />
          </div>

          <section className="card">
            <p className="card__label">How it ended</p>
            <p className="card__value">{endLabel}</p>
            <p className="card__meta">
              {session.endedAt
                ? `Finished ${formatISTTime(session.endedAt)} IST`
                : "Still running"}
            </p>
          </section>

          {error ? (
            <Banner tone="error" title="Refresh failed">
              {error}
            </Banner>
          ) : null}
        </>
      ) : null}

      <div className="screen__footer">
        <Button size="lg" full onClick={() => navigate("/")}>
          Done
        </Button>
      </div>
    </div>
  );
}
