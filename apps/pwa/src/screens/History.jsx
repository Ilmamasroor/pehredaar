import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppBar from "../components/AppBar.jsx";
import Banner from "../components/Banner.jsx";
import Button from "../components/Button.jsx";
import { SkeletonCard } from "../components/Skeleton.jsx";
import * as api from "../api/rest-client.js";
import { useStoveStatus } from "../hooks/useStoveStatus.js";
import { VERDICT } from "../shared/constants.js";
import { END_REASON_LABEL, MODE_LABEL, STATE_LABEL } from "../shared/labels.js";
import {
  elapsedMs,
  formatDuration,
  formatISTDay,
  formatISTTime,
} from "../shared/format.js";

/**
 * Accuracy is read from corrections: every alert the cook answered with a
 * verdict counts once, and CONFIRM is a correct alert. A session the API sent
 * without events tells us nothing, so it is skipped instead of counted as 0.
 */
function accuracyFromSessions(sessions) {
  let answered = 0;
  let confirmed = 0;
  let known = false;

  sessions.forEach((session) => {
    if (!Array.isArray(session.events)) return;
    known = true;
    const verdicts = new Map();
    session.events.forEach((event) => {
      if (event.type === "FEEDBACK" && event.alertId)
        verdicts.set(event.alertId, event.verdict);
    });
    verdicts.forEach((verdict) => {
      answered += 1;
      if (verdict === VERDICT.CONFIRM) confirmed += 1;
    });
  });

  return {
    known,
    answered,
    percent: answered > 0 ? Math.round((confirmed / answered) * 100) : null,
  };
}

export default function History() {
  const navigate = useNavigate();
  const { stoveId } = useStoveStatus();
  const [sessions, setSessions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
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
    load();
  }, [load]);

  const accuracy = useMemo(
    () => accuracyFromSessions(sessions ?? []),
    [sessions],
  );
  const accuracyMeta = !accuracy.known
    ? "--"
    : accuracy.answered === 0
      ? "No corrections yet"
      : `${accuracy.answered} ${accuracy.answered === 1 ? "correction" : "corrections"}`;

  return (
    <div className="screen">
      <AppBar
        title="History"
        subtitle="Past sessions"
        onBack={() => navigate("/")}
      />

      {error ? (
        <Banner
          tone="error"
          title="Could not load history"
          action={
            <Button variant="ghost" size="sm" onClick={load}>
              Retry
            </Button>
          }
        >
          {error}
        </Banner>
      ) : null}

      {loading && !sessions ? (
        <>
          <SkeletonCard lines={2} height={100} />
          <SkeletonCard lines={3} height={180} />
        </>
      ) : (
        <>
          <section className="card accuracy">
            <div>
              <p className="card__label">Accuracy from corrections</p>
              <p className="accuracy__value">
                {accuracy.percent === null ? "--" : `${accuracy.percent}%`}
              </p>
            </div>
            <p className="accuracy__meta">{accuracyMeta}</p>
          </section>

          <section className="section">
            <div className="section__head">
              <h2 className="section__title">Sessions</h2>
              <span className="section__meta">{sessions?.length ?? 0}</span>
            </div>

            {sessions && sessions.length > 0 ? (
              <ul className="history-list">
                {sessions.map((session) => {
                  // A list row without events means "not sent", not "no alerts".
                  const alerts = Array.isArray(session.events)
                    ? session.events.filter((event) => event.type === "ALERT")
                        .length
                    : null;
                  return (
                    <li key={session.sessionId}>
                      <button
                        type="button"
                        className="history-row"
                        onClick={() =>
                          navigate(`/session/${session.sessionId}/summary`, {
                            state: { from: "history" },
                          })
                        }
                      >
                        <span className="history-row__top">
                          <span className="history-row__mode">
                            {MODE_LABEL[session.mode] ?? session.mode}
                          </span>
                          <span className="history-row__when">
                            {formatISTDay(session.startedAt)} ·{" "}
                            {formatISTTime(session.startedAt)}
                          </span>
                        </span>
                        <span className="history-row__bottom">
                          <span className="history-row__end">
                            {END_REASON_LABEL[session.endReason] ??
                              STATE_LABEL[session.state] ??
                              "In progress"}
                          </span>
                          <span className="history-row__meta">
                            {formatDuration(
                              elapsedMs(session.startedAt, session.endedAt),
                            )}{" "}
                            ·{" "}
                            {alerts === null
                              ? "--"
                              : `${alerts} ${alerts === 1 ? "alert" : "alerts"}`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="card empty">
                <p className="empty__title">No sessions yet</p>
                <p className="empty__text">
                  Finished and stopped sessions show up here.
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
