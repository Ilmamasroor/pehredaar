export default function Meter({ label, value = 0, hint, tone = "saffron" }) {
  const percent = Math.max(0, Math.min(100, Math.round(value * 100)));

  return (
    <div className={`meter meter--${tone}`}>
      <div className="meter__head">
        <span className="meter__label">{label}</span>
        <span className="meter__value">{percent}%</span>
      </div>
      <span className="meter__track" aria-hidden="true">
        <span className="meter__fill" style={{ width: `${percent}%` }} />
      </span>
      {hint ? <p className="meter__hint">{hint}</p> : null}
    </div>
  );
}
