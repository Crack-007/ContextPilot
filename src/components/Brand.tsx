import { cn } from "@/utils/cn";

export function BrandMark({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <span className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 32 32" width={size} height={size} role="img" aria-label="ContextPilot mark">
        <defs>
          <linearGradient id="cp-mark-gradient" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
            <stop stopColor="#A79FFF" />
            <stop offset="0.55" stopColor="#7D6FF3" />
            <stop offset="1" stopColor="#4C9BFF" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="30" height="30" rx="9" fill="#0F172B" stroke="url(#cp-mark-gradient)" strokeOpacity="0.65" />
        <path
          d="M8.2 11.4c2.1-3.2 5.4-4.9 8.8-4.7M6.4 16c2.4-4 6.7-6.2 10.9-5.7M8.8 21c1.4-2.4 3.7-4.1 6.3-4.8"
          stroke="url(#cp-mark-gradient)"
          strokeWidth="1.7"
          strokeLinecap="round"
          fill="none"
        />
        <path d="M20.2 10.1 25 16l-4.8 5.9-4.8-5.9 4.8-5.9Z" fill="#E9EDF6" fillOpacity="0.92" />
        <path d="M20.2 13.1 22 16l-1.8 2.9L18.4 16l1.8-2.9Z" fill="#6F63ED" />
        <circle cx="20.2" cy="24.7" r="1.3" fill="#58A6FF" />
      </svg>
    </span>
  );
}

export function BrandLockup({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <BrandMark size={27} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[13.5px] font-semibold tracking-[-0.02em] text-ink">ContextPilot</span>
          <span className="mt-1 text-[8.5px] font-medium uppercase tracking-[0.16em] text-faint">Understand · Connect · Move</span>
        </span>
      )}
    </span>
  );
}
