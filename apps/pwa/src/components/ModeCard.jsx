import ModeIcon from "./ModeIcon.jsx";

export default function ModeCard({
  mode,
  label,
  hint,
  autoOff,
  disabled,
  onClick,
}) {
  return (
    <button
      type="button"
      className="mode-card"
      data-mode={mode}
      onClick={onClick}
      disabled={disabled}
      aria-label={`${label}${autoOff ? ", auto-off available" : ""}`}
    >
      <span className="mode-card__icon">
        <ModeIcon mode={mode} />
      </span>
      <span className="mode-card__text">
        <span className="mode-card__label">{label}</span>
        <span className="mode-card__hint">{hint}</span>
      </span>
      {autoOff ? <span className="mode-card__badge">Auto-off</span> : null}
      <span className="mode-card__chevron" aria-hidden="true">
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
  );
}
