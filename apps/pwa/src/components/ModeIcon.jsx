import { MODE } from "../shared/constants.js";

const ICONS = {
  [MODE.MILK]: (
    <>
      <path d="M4.5 10.5h15v4.8A4.7 4.7 0 0 1 14.8 20H9.2a4.7 4.7 0 0 1-4.7-4.7z" />
      <path d="M2.6 12h1.9M19.5 12h1.9" />
      <path d="M9 7.4c0-1.4 1.4-1.9 1.4-3.2M13.6 7.4c0-1.4 1.4-1.9 1.4-3.2" />
    </>
  ),
  [MODE.PRESSURE_COOKER]: (
    <>
      <rect x="4" y="9" width="16" height="9.4" rx="3" />
      <path d="M5 9V7.6h14V9" />
      <circle cx="12" cy="4.6" r="1.4" />
      <path d="M15.6 4.4c1.2-.9 2.4-.6 3.2.2" />
    </>
  ),
  [MODE.ONION]: (
    <>
      <path d="M12 3.4c1.7 0 2.7 1.2 2.9 2.4 2.4.9 3.9 3 3.9 5.4 0 3.4-3 6.1-6.8 6.1S5.2 14.6 5.2 11.2c0-2.4 1.5-4.5 3.9-5.4.2-1.2 1.2-2.4 2.9-2.4z" />
      <path d="M12 6v11M9.2 8.2c-.8 1.4-1.2 2.9-1.2 4.4M14.8 8.2c.8 1.4 1.2 2.9 1.2 4.4" />
    </>
  ),
  [MODE.MASALA]: (
    <>
      <path d="M3.4 10.6h17.2c-.5 4.6-4 7.8-8.6 7.8s-8.1-3.2-8.6-7.8z" />
      <path d="M6.6 7.4c.6-1.6 2.9-2.6 5.4-2.6s4.8 1 5.4 2.6" />
      <circle cx="9.4" cy="13.6" r="1" fill="currentColor" stroke="none" />
      <circle cx="13.2" cy="15.2" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  [MODE.SIMMER]: (
    <>
      <path d="M12 3.2c3.1 4 5 5.6 5 8.6a5 5 0 0 1-10 0c0-3 1.9-4.6 5-8.6z" />
      <path d="M12 8.8c1.2 1.7 2 2.3 2 3.5a2 2 0 1 1-4 0c0-1.2.8-1.8 2-3.5z" />
      <path d="M4 21h16" />
    </>
  ),
};

export default function ModeIcon({ mode, size = 24 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[mode] ?? null}
    </svg>
  );
}
