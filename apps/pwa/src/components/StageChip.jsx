import { stageLabel } from "../shared/labels.js";
import { formatConfidence } from "../shared/format.js";

export default function StageChip({ stage, confidence }) {
  const percent =
    typeof confidence === "number" ? Math.round(confidence * 100) : 0;

  return (
    <div className="stage-chip">
      <div className="stage-chip__row">
        <span className="stage-chip__eyebrow">Stage</span>
        <span className="stage-chip__label">
          {stage ? stageLabel(stage) : "Waiting for the first frame"}
        </span>
        <span className="stage-chip__confidence">
          {formatConfidence(confidence)}
        </span>
      </div>
      <span className="stage-chip__track" aria-hidden="true">
        <span
          className="stage-chip__fill"
          style={{ width: `${Math.max(4, Math.min(100, percent))}%` }}
        />
      </span>
    </div>
  );
}
