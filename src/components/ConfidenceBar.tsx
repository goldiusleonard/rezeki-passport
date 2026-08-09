import { Progress } from "@/components/ui/progress";
import { formatPercent } from "@/lib/format";

export function ConfidenceBar({
  value,
  label = "Proof confidence",
}: {
  value: number;
  label?: string;
}) {
  const pct = Math.round(value * 100);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{formatPercent(value)}</span>
      </div>
      <Progress value={pct} className="h-2" />
    </div>
  );
}
