import { appConfig } from "@/config";
import { cn } from "@/lib/utils";

const STEPS = [
  { href: "/onboarding", label: "Start" },
  { href: "/upload", label: "Upload" },
  { href: "/review", label: "Review" },
  { href: "/dashboard", label: "Passport" },
  { href: "/cashflow", label: "Cashflow" },
  { href: "/split", label: "Split" },
  { href: "/share-settings", label: "Share" },
] as const;

export function StepProgress({ current }: { current: string }) {
  const idx = STEPS.findIndex((s) => s.href === current);
  return (
    <nav aria-label="Progress" className="flex flex-wrap gap-1.5">
      {STEPS.map((step, i) => (
        <span
          key={step.href}
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs",
            i === idx
              ? "bg-primary text-primary-foreground"
              : i < idx
                ? "bg-muted text-foreground"
                : "bg-muted/60 text-muted-foreground",
          )}
        >
          {step.label}
        </span>
      ))}
    </nav>
  );
}

export function AppShell({
  children,
  current,
  title,
  subtitle,
}: {
  children: React.ReactNode;
  current?: string;
  title?: string;
  subtitle?: string;
}) {
  return (
    <div className="min-h-full bg-[radial-gradient(ellipse_at_top,_oklch(0.97_0.02_195),_oklch(0.99_0.005_210)_45%,_white)]">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/90 backdrop-blur">
        <div
          className="mx-auto flex flex-col gap-3 px-4 py-4 sm:px-6"
          style={{ maxWidth: appConfig.theme.contentMaxWidth }}
        >
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="text-lg font-semibold tracking-tight text-[oklch(0.28_0.04_210)]">
                {appConfig.app.name}
              </p>
              <p className="text-xs text-muted-foreground">{appConfig.app.tagline}</p>
            </div>
          </div>
          {current ? <StepProgress current={current} /> : null}
        </div>
      </header>
      <main
        className="mx-auto px-4 py-8 sm:px-6"
        style={{ maxWidth: appConfig.theme.contentMaxWidth }}
      >
        {(title || subtitle) && (
          <div className="mb-8 space-y-1">
            {title ? (
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                {title}
              </h1>
            ) : null}
            {subtitle ? (
              <p className="text-sm text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
