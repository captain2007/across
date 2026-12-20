import { cn, getInitials } from "@/lib/utils";

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  online?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
  xl: "h-20 w-20 text-xl",
};

export function Avatar({
  src,
  name,
  size = "md",
  online,
  className,
}: AvatarProps) {
  return (
    <div className={cn("relative inline-flex shrink-0", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          className={cn(
            "rounded-full object-cover ring-1 ring-border",
            SIZE_MAP[size]
          )}
        />
      ) : (
        <div
          className={cn(
            "flex items-center justify-center rounded-full bg-secondary font-medium text-secondary-foreground ring-1 ring-border",
            SIZE_MAP[size]
          )}
        >
          {getInitials(name || "A")}
        </div>
      )}
      {online !== undefined && (
        <span
          className={cn(
            "absolute bottom-0 right-0 rounded-full ring-2 ring-background",
            size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3",
            online ? "bg-emerald-500" : "bg-muted-foreground/40"
          )}
          aria-label={online ? "Online" : "Offline"}
        />
      )}
    </div>
  );
}
