import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const styles = {
  green: "border-transparent bg-[var(--risk-green)]/15 text-[var(--risk-green)]",
  yellow:
    "border-transparent bg-[var(--risk-yellow)]/20 text-[oklch(0.45_0.1_85)]",
  red: "border-transparent bg-[var(--risk-red)]/15 text-[var(--risk-red)]",
} as const;

export function RiskBadge({
  level,
  className,
}: {
  level: "green" | "yellow" | "red";
  className?: string;
}) {
  const label = level === "green" ? "Low risk" : level === "yellow" ? "Watch" : "High risk";
  return (
    <Badge className={cn(styles[level], className)} variant="outline">
      {label}
    </Badge>
  );
}
