export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="myth-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="0.55" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#fbbf24" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="27" fill="none" stroke="url(#myth-g)" strokeWidth="3" strokeDasharray="120 50" />
      <path d="M18 44V22l14 14 14-14v22" fill="none" stroke="url(#myth-g)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="52" cy="14" r="4" fill="#fbbf24" />
      <circle cx="10" cy="46" r="3" fill="#a78bfa" />
    </svg>
  );
}
