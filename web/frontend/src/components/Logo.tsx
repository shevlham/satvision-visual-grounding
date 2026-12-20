/** Logo SatVision GIS: bingkai deteksi di atas orbit satelit. Selaras dengan public/favicon.svg. */
export default function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg className="logo" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <defs>
          <linearGradient id="sv-logo-g" x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#5b8dff"/><stop offset="1" stopColor="#1fd1a8"/>
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="9" fill="url(#sv-logo-g)"/>
        <ellipse cx="16" cy="16" rx="12.5" ry="5" transform="rotate(-28 16 16)" fill="none" stroke="#fff" strokeOpacity=".38" strokeWidth="1.4"/>
        <path d="M9 13V10.5A1.5 1.5 0 0 1 10.5 9H13M19 9h2.5A1.5 1.5 0 0 1 23 10.5V13M23 19v2.5a1.5 1.5 0 0 1-1.5 1.5H19M13 23h-2.5A1.5 1.5 0 0 1 9 21.5V19" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round"/>
        <circle cx="16" cy="16" r="2.6" fill="#fff"/>
        <circle cx="24.6" cy="9.2" r="1.7" fill="#fff"/>
    </svg>
  );
}
