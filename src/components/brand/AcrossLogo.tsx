import { cn } from "@/lib/utils";

interface AcrossLogoProps {
  className?: string;
  size?: number;
  showWordmark?: boolean;
  showTagline?: boolean;
}

export function AcrossLogo({
  className,
  size = 32,
  showWordmark = true,
  showTagline = false,
}: AcrossLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 128 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="128" height="128" rx="32" className="fill-primary" />
        <path
          d="M26 78C38 46 62 34 86 42C94 45 99 50 102 56"
          stroke="#ffffff"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M102 72C90 92 66 96 44 86C36 82 30 76 26 70"
          stroke="#a7d7d9"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <circle cx="38" cy="54" r="6" fill="#ffffff" />
        <circle cx="90" cy="76" r="6" fill="#a7d7d9" />
      </svg>
      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span className="text-base font-semibold tracking-tight text-foreground">
            ACROSS
          </span>
          {showTagline && (
            <span className="mt-0.5 text-[11px] font-normal text-muted-foreground">
              Beyond Borders. Closer Together.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
