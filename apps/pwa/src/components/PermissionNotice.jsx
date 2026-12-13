export default function PermissionNotice({
  title,
  message,
  onRetry,
  retryLabel = "Try again",
}) {
  return (
    <div className="permission" role="alert">
      <span className="permission__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26">
          <path
            d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.2-1.8h5l1.2 1.8h1.8A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M4 20 20 4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <p className="permission__title">{title}</p>
      <p className="permission__text">{message}</p>
      {onRetry ? (
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={onRetry}
        >
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
