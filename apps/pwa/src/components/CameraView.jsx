import { CAMERA_CONFIG } from "../config/camera.js";
import PermissionNotice from "./PermissionNotice.jsx";
import Skeleton from "./Skeleton.jsx";

const BOX = CAMERA_CONFIG.FRAMING_BOX;
const BOX_STYLE = {
  left: `${BOX.x * 100}%`,
  top: `${BOX.y * 100}%`,
  width: `${BOX.width * 100}%`,
  height: `${BOX.height * 100}%`,
};

/** Camera preview with the framing box the frame is cropped to. */
export default function CameraView({
  videoRef,
  status,
  error,
  onRetry,
  guide = true,
  note = "Pot inside the box. Pan only - keep faces out of frame.",
}) {
  const waiting = status === "idle" || status === "starting";

  return (
    <div className="camera">
      <video
        ref={videoRef}
        className="camera__video"
        playsInline
        muted
        autoPlay
      />

      {status === "ready" && guide ? (
        <div className="camera__guide" aria-hidden="true">
          <span className="camera__box" style={BOX_STYLE} />
        </div>
      ) : null}

      {status !== "ready" ? (
        <div className="camera__overlay">
          {waiting ? (
            <div className="camera__loading">
              <Skeleton width="62%" height={16} />
              <Skeleton width="44%" height={12} />
              <p className="camera__loading-text">Starting the camera</p>
            </div>
          ) : (
            <PermissionNotice
              title="Camera is blocked"
              message={error}
              onRetry={onRetry}
            />
          )}
        </div>
      ) : null}

      {note && status === "ready" ? (
        <p className="camera__note">{note}</p>
      ) : null}
    </div>
  );
}
