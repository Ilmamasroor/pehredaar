export default function Skeleton({
  width = "100%",
  height = 16,
  radius = 10,
  className = "",
}) {
  return (
    <span
      className={`skeleton ${className}`.trim()}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

/** A card-shaped placeholder, so no screen is ever blank while it loads. */
export function SkeletonCard({ lines = 3, height = 96 }) {
  return (
    <div className="card skeleton-card" style={{ minHeight: height }}>
      <Skeleton width="45%" height={18} />
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton
          key={index}
          width={index === lines - 1 ? "65%" : "100%"}
          height={12}
        />
      ))}
    </div>
  );
}
