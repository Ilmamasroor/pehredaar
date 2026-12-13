import Banner from "./Banner.jsx";
import OfflineBanner from "./OfflineBanner.jsx";
import { VERDICT } from "../shared/constants.js";
import { stageLabel } from "../shared/labels.js";
import { formatConfidence } from "../shared/format.js";
import { alertMessageForStage } from "../shared/alert-messages.js";

/**
 * One alert, as a full-screen layer over whatever is underneath. LiveSession
 * renders it on top of itself, so the camera, the whistle detector and the
 * socket keep running while the cook reads it.
 */
export default function AlertScreen({
  alert,
  busy = null,
  onVerdict,
  actionError = null,
  onDismissError,
}) {
  const level = alert?.level === "AMBER" ? "amber" : "red";
  const message = alert?.message || alertMessageForStage(alert?.stage);

  return (
    <div className={`alert-screen alert-screen--${level}`} role="alert">
      <div className="alert-screen__top">
        <span className="alert-screen__level">
          {level === "red" ? "Auto-off" : "Call-back"}
        </span>
        {alert?.stage ? (
          <span className="alert-screen__stage">{stageLabel(alert.stage)}</span>
        ) : null}
      </div>

      <OfflineBanner />

      <div className="alert-screen__body">
        <h1 className="alert-screen__message">{message}</h1>

        {alert?.frameUrl ? (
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
            Confidence {formatConfidence(alert?.confidence)}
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
                onClick={onDismissError}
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
          onClick={() => onVerdict(VERDICT.CONFIRM)}
          disabled={Boolean(busy)}
        >
          {busy === VERDICT.CONFIRM ? "Sending..." : "Got it"}
        </button>
        <button
          type="button"
          className="alert-btn"
          onClick={() => onVerdict(VERDICT.NOT_YET)}
          disabled={Boolean(busy)}
        >
          {busy === VERDICT.NOT_YET ? "Sending..." : "Not yet"}
        </button>
        <button
          type="button"
          className="alert-btn"
          onClick={() => onVerdict(VERDICT.WRONG)}
          disabled={Boolean(busy)}
        >
          {busy === VERDICT.WRONG ? "Sending..." : "Wrong"}
        </button>
      </div>
    </div>
  );
}
