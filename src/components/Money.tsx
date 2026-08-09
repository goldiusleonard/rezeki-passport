import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/format";

export function Money({
  amount,
  className,
}: {
  amount: number;
  className?: string;
}) {
  return (
    <span className={cn("tabular-nums font-medium tracking-tight", className)}>
      {formatMoney(amount)}
    </span>
  );
}
