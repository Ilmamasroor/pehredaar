export default function StatusDot({ online, label, tone }) {
  const state = tone ?? (online ? "on" : "off");
  return (
    <span className={`status-dot status-dot--${state}`}>
      <span className="status-dot__dot" aria-hidden="true" />
      <span className="status-dot__label">{label}</span>
    </span>
  );
}
