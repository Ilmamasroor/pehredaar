import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppBar from "../components/AppBar.jsx";
import Banner from "../components/Banner.jsx";
import Button from "../components/Button.jsx";
import Skeleton, { SkeletonCard } from "../components/Skeleton.jsx";
import StatusDot from "../components/StatusDot.jsx";
import * as api from "../api/rest-client.js";
import { usePush } from "../hooks/usePush.js";
import { useStoveStatus } from "../hooks/useStoveStatus.js";
import { END_REASON_LABEL, MODE_LABEL, STATE_LABEL } from "../shared/labels.js";
import {
  formatISTDay,
  formatISTTime,
  formatRelative,
} from "../shared/format.js";

export default function Home() {
  const navigate = useNavigate();
  const {
    stoveId,
    stove,
    online,
    loading: statusLoading,
    error: statusError,
    reload,
  } = useStoveStatus();
  const [sessions, setSessions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  usePush();

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getSessions(stoveId);
      setSessions(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [stoveId]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const last = sessions?.[0] ?? null;
  const stoveName = stove?.name ?? "Kitchen stove";
  const statusLabel =
    statusLoading && online === null
      ? "Checking"
      : online
        ? "Online"
        : "Offline";

  return (
    <div className="screen">
      <AppBar title="Pehredaar" subtitle="Cook" />

      {statusError ? (
        <Banner
          tone="error"
          title="Could not reach the stove"
          action={
            <Button variant="ghost" size="sm" onClick={reload}>
              Retry
            </Button>
          }
        >
          {statusError.message}
        </Banner>
      ) : null}

      <section className="hero">
        <div className="hero__top">
          <div>
            <p className="hero__eyebrow">Stove</p>
            {statusLoading && !stove ? (
              <Skeleton width={150} height={26} />
            ) : (
              <h1 className="hero__name">{stoveName}</h1>
            )}
          </div>
          <StatusDot
            online={Boolean(online)}
            label={statusLabel}
            tone={online ? "on" : "off"}
          />
        </div>

        <p className="hero__line">
          {online
            ? "Watching the pot and ready to turn the gas down or off."
            : "Alerts still work. Auto-off needs the device online."}
        </p>

        <Button size="lg" full onClick={() => navigate("/mode")}>
          Start cooking
        </Button>
      </section>

      <section className="section">
        <div className="section__head">
          <h2 className="section__title">Last session</h2>
          {last ? (
            <span className="section__meta">
              {formatRelative(last.startedAt)}
            </span>
          ) : null}
        </div>

        {loading && !sessions ? (
          <SkeletonCard lines={2} height={110} />
        ) : error ? (
          <Banner
            tone="error"
            title="Could not load sessions"
            action={
              <Button variant="ghost" size="sm" onClick={loadSessions}>
                Retry
              </Button>
            }
          >
            {error}
          </Banner>
        ) : last ? (
          <button
            type="button"
            className="last-session"
            onClick={() =>
              navigate(`/session/${last.sessionId}/summary`, {
                state: { from: "home" },
              })
            }
          >
            <span className="last-session__icon" aria-hidden="true">
              {MODE_LABEL[last.mode]?.slice(0, 1) ?? "?"}
            </span>
            <span className="last-session__body">
              <span className="last-session__mode">
                {MODE_LABEL[last.mode] ?? last.mode}
              </span>
              <span className="last-session__when">
                {formatISTDay(last.startedAt)} · {formatISTTime(last.startedAt)}
              </span>
              <span className="last-session__end">
                {END_REASON_LABEL[last.endReason] ??
                  STATE_LABEL[last.state] ??
                  "In progress"}
              </span>
            </span>
            <span className="last-session__chevron" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18">
                <path
                  d="M9 5l7 7-7 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
        ) : (
          <div className="card empty">
            <p className="empty__title">No sessions yet</p>
            <p className="empty__text">
              Start cooking and Pehredaar will keep an eye on the pot.
            </p>
          </div>
        )}
      </section>

      <section className="section">
        <h2 className="section__title">Stove</h2>
        <div className="row">
          <Button variant="secondary" onClick={() => navigate("/calibrate")}>
            Calibrate
          </Button>
          <Button variant="secondary" onClick={() => navigate("/history")}>
            History
          </Button>
        </div>
      </section>

      <p className="footnote">One stove · {stoveId}</p>
    </div>
  );
}
