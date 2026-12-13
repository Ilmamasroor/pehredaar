import { useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import AlertScreen from "../components/AlertScreen.jsx";
import Banner from "../components/Banner.jsx";
import Skeleton, { SkeletonCard } from "../components/Skeleton.jsx";
import { useSession } from "../hooks/useSession.js";
import { TERMINAL_STATES } from "../shared/constants.js";

/**
 * Deep link to a single alert. The live session shows alerts as a layer on top
 * of itself, so this screen is only reached by a URL.
 */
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
    <AlertScreen
      alert={alert}
      busy={busy}
      onVerdict={handleVerdict}
      actionError={actionError}
      onDismissError={clearActionError}
    />
  );
}
