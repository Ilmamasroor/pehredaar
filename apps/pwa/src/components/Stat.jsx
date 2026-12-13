export default function Stat({ label, value, sub, tone = "default" }) {
  return (
    <div className={`stat stat--${tone}`}>
      <p className="stat__label">{label}</p>
      <p className="stat__value">{value}</p>
      {sub ? <p className="stat__sub">{sub}</p> : null}
    </div>
  );
}
