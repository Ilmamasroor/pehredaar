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
          <img src="/icons/logo-192.png" alt="" width="44" height="44" />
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
