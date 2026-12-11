export default function Stepper({
  id,
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}) {
  const clamp = (next) => Math.max(min, Math.min(max, next));

  return (
    <div className="stepper">
      <div className="stepper__head">
        <span className="stepper__label" id={`${id}-label`}>
          {label}
        </span>
        {hint ? <span className="stepper__hint">{hint}</span> : null}
      </div>

      <div
        className="stepper__row"
        role="group"
        aria-labelledby={`${id}-label`}
      >
        <button
          type="button"
          className="stepper__btn"
          onClick={() => onChange(clamp(value - step))}
          disabled={value <= min}
          aria-label={`Decrease ${label}`}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path
              d="M6 12h12"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <div className="stepper__value">
          <span className="stepper__number">{value}</span>
          <span className="stepper__unit">{unit}</span>
        </div>

        <button
          type="button"
          className="stepper__btn"
          onClick={() => onChange(clamp(value + step))}
          disabled={value >= max}
          aria-label={`Increase ${label}`}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path
              d="M12 6v12M6 12h12"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
