export default function AppBar({ title, subtitle, onBack, right }) {
  return (
    <header className="appbar">
      {onBack ? (
        <button
          type="button"
          className="appbar__back"
          onClick={onBack}
          aria-label="Go back"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M15 5l-7 7 7 7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ) : (
        <span className="appbar__mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22">
            <path
              d="M12 2.5 20 5.5v6c0 4.6-3.3 7.9-8 9.5-4.7-1.6-8-4.9-8-9.5v-6z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path d="M8.5 10.5h7v1.8a3.5 3.5 0 0 1-7 0z" fill="currentColor" />
            <circle cx="12" cy="8.4" r="1" fill="currentColor" />
          </svg>
        </span>
      )}

      <div className="appbar__titles">
        <p className="appbar__title">{title}</p>
        {subtitle ? <p className="appbar__subtitle">{subtitle}</p> : null}
      </div>

      {right ? <div className="appbar__right">{right}</div> : null}
    </header>
  );
}
