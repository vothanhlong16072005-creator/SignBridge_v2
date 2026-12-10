import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

export function BrandHandLogo({ className = "h-8 w-8", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="40" height="40" rx="12" fill="url(#sb-logo-grad)" />
      <path
        d="M14 22.5V13.5a1.5 1.5 0 0 1 3 0v6.5m0-8a1.5 1.5 0 0 1 3 0v8m0-7a1.5 1.5 0 0 1 3 0v7.5m0-4.5a1.5 1.5 0 0 1 3 0v7.5c0 4.4-3.3 7.5-7.5 7.5-3.2 0-5.4-1.7-6.9-4.5l-1.9-3.5a1.5 1.5 0 0 1 2.4-1.8l1.9 2.3V22.5Z"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="sb-logo-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#0369A1" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function GreetingHandsIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#E0F2FE" />
      <path
        d="M11 17v-5a1.2 1.2 0 1 1 2.4 0v4.2m0-5.4a1.2 1.2 0 1 1 2.4 0V16m0-4.4a1.2 1.2 0 1 1 2.4 0v5.2m0-2.6a1.2 1.2 0 1 1 2.4 0v4.4c0 3.3-2.5 5.4-5.6 5.4-2.4 0-4.1-1.3-5.2-3.4l-1.2-2.2a1.2 1.2 0 0 1 2-1.2l.9 1.1"
        stroke="#0284C7"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M22.5 9.5c1 .8 1.5 1.8 1.5 3" stroke="#0EA5E9" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function FoodCupIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#FEF3C7" />
      <path
        d="M9 14h10v5a4.5 4.5 0 0 1-4.5 4.5h-1A4.5 4.5 0 0 1 9 19v-5Z"
        fill="#FDE68A"
        stroke="#B45309"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M19 15h2.2a2 2 0 0 1 0 4H19" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12 9.5v2m4-2v2" stroke="#D97706" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function FamilyHeartIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#DCFCE7" />
      <circle cx="12.5" cy="12" r="2.6" fill="#86EFAC" stroke="#15803D" strokeWidth="1.7" />
      <circle cx="20" cy="13" r="2.1" fill="#86EFAC" stroke="#15803D" strokeWidth="1.7" />
      <path
        d="M8.5 22.5c.4-2.8 2.2-4.3 4.5-4.3s4.1 1.5 4.5 4.3M17.5 22.5c.3-2 1.5-3.2 3.2-3.2 1.6 0 2.7 1.2 3 3.2"
        stroke="#15803D"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function StudyBookIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#E0E7FF" />
      <path
        d="M9 10.5c2.4-.9 4.9-.5 7 1 2.1-1.5 4.6-1.9 7-1v11c-2.4-.9-4.9-.5-7 1-2.1-1.5-4.6-1.9-7-1v-11Z"
        fill="#C7D2FE"
        stroke="#3730A3"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M16 11.5v11" stroke="#3730A3" strokeWidth="1.8" />
    </svg>
  );
}

export function DailySunIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#CCFBF1" />
      <circle cx="16" cy="16" r="4.2" fill="#5EEAD4" stroke="#0F766E" strokeWidth="1.8" />
      <path
        d="M16 8.5v2m0 11v2m7.5-7.5h-2m-11 0h-2m12.8-5.3-1.4 1.4m-7.8 7.8-1.4 1.4m9.2 0-1.4-1.4m-7.8-7.8-1.4-1.4"
        stroke="#0F766E"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AlphabetCardsIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#FCE7F3" />
      <rect x="8.5" y="10" width="9.5" height="12.5" rx="2.5" fill="#FBCFE8" stroke="#9D174D" strokeWidth="1.7" />
      <rect x="14.5" y="9" width="9.5" height="12.5" rx="2.5" fill="#FFFFFF" stroke="#9D174D" strokeWidth="1.7" />
      <path d="M17.5 18l1.7-5 1.8 5m-3-1.4h2.5" stroke="#9D174D" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AiVisionIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#E0F2FE" />
      <path
        d="M8.5 13V10.5a2 2 0 0 1 2-2H13m6 0h2.5a2 2 0 0 1 2 2V13m0 6v2.5a2 2 0 0 1-2 2H19m-6 0h-2.5a2 2 0 0 1-2-2V19"
        stroke="#0369A1"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="3.5" fill="#7DD3FC" stroke="#0369A1" strokeWidth="1.8" />
    </svg>
  );
}

export function StudioFilmIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#E0F2FE" />
      <rect x="8" y="9.5" width="16" height="13" rx="3" fill="#BAE6FD" stroke="#0369A1" strokeWidth="1.8" />
      <path d="M14 13.5v5l4.5-2.5-4.5-2.5Z" fill="#0369A1" />
    </svg>
  );
}

export function LiveCallIcon({ className = "h-7 w-7", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <rect width="32" height="32" rx="9" fill="#D1FAE5" />
      <rect x="7.5" y="10.5" width="11.5" height="11" rx="2.5" fill="#A7F3D0" stroke="#047857" strokeWidth="1.8" />
      <path d="M19 14l5-2.5v9L19 18v-4Z" fill="#6EE7B7" stroke="#047857" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function StreakFlameIcon({ className = "h-5 w-5", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} {...props}>
      <path
        d="M12.5 2.5c.8 3.2 4.5 5 4.5 9.5a5 5 0 1 1-10 0c0-2.5 1.3-4.6 3-6.1.3 1.7 1.4 2.6 2.5 2.6-1-2-.5-4.3 0-6Z"
        fill="#FBBF24"
        stroke="#B45309"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function getTopicIcon(topic: string) {
  const key = topic.trim().toLowerCase();
  if (key.includes("food") || key.includes("drink")) return FoodCupIcon;
  if (key.includes("family") || key.includes("people")) return FamilyHeartIcon;
  if (key.includes("study") || key.includes("school")) return StudyBookIcon;
  if (key.includes("daily") || key.includes("time")) return DailySunIcon;
  if (key.includes("alphabet") || key.includes("spell")) return AlphabetCardsIcon;
  return GreetingHandsIcon;
}

