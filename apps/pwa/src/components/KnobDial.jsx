import { formatAngle } from "../shared/format.js";

const CENTER = { x: 70, y: 70 };
const RADIUS = 54;

function pointOnDial(angle) {
  const radians = ((180 - angle) * Math.PI) / 180;
  return {
    x: CENTER.x + RADIUS * Math.cos(radians),
    y: CENTER.y - RADIUS * Math.sin(radians),
  };
}

const TICKS = [0, 45, 90, 135, 180].map((angle) => {
  const outer = pointOnDial(angle);
  const inner = pointOnDial(angle);
  const scale = 0.82;
  return {
    angle,
    x1: outer.x,
    y1: outer.y,
    x2: CENTER.x + (inner.x - CENTER.x) * scale,
    y2: CENTER.y + (inner.y - CENTER.y) * scale,
  };
});

export default function KnobDial({ angle, label = "Knob angle" }) {
  const safe =
    typeof angle === "number" ? Math.max(0, Math.min(180, angle)) : null;
  const tip = safe === null ? null : pointOnDial(safe);

  return (
    <div className="knob">
      <svg
        viewBox="0 0 140 92"
        className="knob__svg"
        role="img"
        aria-label={`${label}: ${formatAngle(safe)}`}
      >
        <path
          d="M16 70 A54 54 0 0 1 124 70"
          fill="none"
          stroke="var(--line-strong)"
          strokeWidth="8"
          strokeLinecap="round"
        />
        {tip ? (
          <path
            d={`M16 70 A54 54 0 0 1 ${tip.x.toFixed(2)} ${tip.y.toFixed(2)}`}
            fill="none"
            stroke="var(--saffron)"
            strokeWidth="8"
            strokeLinecap="round"
          />
        ) : null}
        {TICKS.map((tick) => (
          <line
            key={tick.angle}
            x1={tick.x1.toFixed(2)}
            y1={tick.y1.toFixed(2)}
            x2={tick.x2.toFixed(2)}
            y2={tick.y2.toFixed(2)}
            stroke="var(--ink-3)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ))}
        {tip ? (
          <line
            x1={CENTER.x}
            y1={CENTER.y}
            x2={tip.x.toFixed(2)}
            y2={tip.y.toFixed(2)}
            stroke="var(--ink)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        ) : null}
        <circle cx={CENTER.x} cy={CENTER.y} r="6" fill="var(--ink)" />
        <circle cx={CENTER.x} cy={CENTER.y} r="2.4" fill="var(--cream)" />
      </svg>
      <p className="knob__value">{formatAngle(safe)}</p>
    </div>
  );
}
