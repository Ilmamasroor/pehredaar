import { useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Banner from "../components/Banner.jsx";
import OfflineBanner from "../components/OfflineBanner.jsx";
import Skeleton, { SkeletonCard } from "../components/Skeleton.jsx";
import { useSession } from "../hooks/useSession.js";
import { TERMINAL_STATES, VERDICT } from "../shared/constants.js";
import { stageLabel } from "../shared/labels.js";
import { formatConfidence } from "../shared/format.js";
import { alertMessageForStage } from "../shared/alert-messages.js";

export default function Alert() {
  const { id, alertId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    session,
    loading,
    error,
    state,
    sendFeedback,
    actionError,
    clearActionError,
  } = useSession(id);
  const [busy, setBusy] = useState(null);

  const alert = useMemo(() => {
    const fromRoute = location.state?.alert;
    if (fromRoute?.alertId === alertId) return fromRoute;
    const events = session?.events ?? [];
    return (
      events.find(
        (event) => event.type === "ALERT" && event.alertId === alertId,
      ) ?? null
    );
  }, [location.state, session, alertId]);

  const level = alert?.level === "AMBER" ? "amber" : "red";
  const message = alert?.message || alertMessageForStage(alert?.stage);

  const handleVerdict = async (verdict) => {
    setBusy(verdict);
    const result = await sendFeedback(alertId, verdict);
    setBusy(null);
    if (!result) return;

    const next = result.state ?? state;
    if (TERMINAL_STATES.includes(next)) {
      navigate(`/session/${id}/summary`, { replace: true });
    } else {
      navigate(`/session/${id}/watch`, { replace: true });
    }
  };

  if (!alert && loading) {
    return (
      <div className="screen">
        <Skeleton width="40%" height={14} />
        <SkeletonCard lines={3} height={200} />
        <Skeleton width="100%" height={64} radius={18} />
        <Skeleton width="100%" height={56} radius={18} />
      </div>
    );
  }

  if (!alert) {
    return (
      <div className="screen">
        <Banner tone={error ? "error" : "info"} title="Alert not available">
          {error || "This alert is no longer on screen. Keep watching the pot."}
        </Banner>
        <div className="screen__footer">
          <button
            type="button"
            className="btn btn--primary btn--lg btn--full"
            onClick={() => navigate(`/session/${id}/watch`, { replace: true })}
          >
            Back to live watch
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`alert-screen alert-screen--${level}`}>
      <div className="alert-screen__top">
        <span className="alert-screen__level">
          {level === "red" ? "Auto-off" : "Call-back"}
        </span>
        {alert.stage ? (
          <span className="alert-screen__stage">{stageLabel(alert.stage)}</span>
        ) : null}
      </div>

      <OfflineBanner />

      <div className="alert-screen__body">
        <h1 className="alert-screen__message">{message}</h1>

        {alert.frameUrl ? (
          <figure className="alert-screen__figure">
            <img
              className="alert-screen__frame"
              src={alert.frameUrl}
              alt="The frame that triggered this alert"
            />
            <figcaption className="alert-screen__caption">
              Confidence {formatConfidence(alert.confidence)}
            </figcaption>
          </figure>
        ) : (
          <p className="alert-screen__caption">
            Confidence {formatConfidence(alert.confidence)}
          </p>
        )}
      </div>

      {actionError ? (
        <div className="alert-screen__error">
          <Banner
            tone="error"
            title="Feedback not sent"
            action={
              <button
                type="button"
                className="alert-link"
                onClick={clearActionError}
              >
                Dismiss
              </button>
            }
          >
            {actionError}
          </Banner>
        </div>
      ) : null}

      <div className="alert-screen__actions">
        <button
          type="button"
          className="alert-btn alert-btn--primary"
          onClick={() => handleVerdict(VERDICT.CONFIRM)}
          disabled={Boolean(busy)}
        >
          {busy === VERDICT.CONFIRM ? "Sending..." : "Got it"}
        </button>
        <button
          type="button"
          className="alert-btn"
          onClick={() => handleVerdict(VERDICT.NOT_YET)}
          disabled={Boolean(busy)}
        >
          {busy === VERDICT.NOT_YET ? "Sending..." : "Not yet"}
        </button>
        <button
          type="button"
          className="alert-btn"
          onClick={() => handleVerdict(VERDICT.WRONG)}
          disabled={Boolean(busy)}
        >
          {busy === VERDICT.WRONG ? "Sending..." : "Wrong"}
        </button>
      </div>
    </div>
  );
}
