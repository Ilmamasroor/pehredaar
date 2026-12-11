import Banner from "./Banner.jsx";
import { useStoveStatus } from "../hooks/useStoveStatus.js";

/** The one offline line, shown on every screen while the device is unreachable. */
export default function OfflineBanner() {
  const { online, loading } = useStoveStatus();
  if (loading || online === null || online) return null;

  return (
    <Banner tone="warning" title="Device offline">
      Stove device is offline - alerts still work, auto-off won't.
    </Banner>
  );
}
