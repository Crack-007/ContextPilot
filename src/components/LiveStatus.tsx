import { AlertTriangle, CheckCircle2, Plug, RefreshCw, XCircle } from "lucide-react";
import { useApp } from "@/store/AppStore";
import { Badge, Button, Card, Skeleton } from "@/components/ui";
import { PageHeader } from "@/components/shared";
import { cn } from "@/utils/cn";


function MetricSkeleton() {
  return (
    <Card className="p-3.5">
      <div className="flex items-center justify-between">
        <Skeleton className="size-6 rounded-md" />
        <Skeleton className="h-5 w-14 rounded" />
      </div>
      <Skeleton className="mt-3 h-6 w-12 rounded" />
      <Skeleton className="mt-2 h-3 w-24 rounded" />
      <Skeleton className="mt-1.5 h-2.5 w-32 rounded" />
    </Card>
  );
}

/** Loading, error and partial-data states for the live workspace. */
export function LiveStatus() {
  const { live, reloadLive, setMode, navigate } = useApp();

  if (live.status === "error") {
    return (
      <div className="mx-auto max-w-3xl">
        <Card className="animate-enter overflow-hidden">
          <div className="border-b border-line bg-[linear-gradient(120deg,rgba(244,112,139,.07),transparent_55%)] px-6 py-5">
            <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-rose/25 bg-rose/10 text-rose">
              <XCircle className="size-5" strokeWidth={1.7} aria-hidden />
            </div>
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Live workspace could not be loaded</h2>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              ContextPilot did not receive the context it needs, so nothing is shown in its place. The message below is the
              actual failure, not a summary.
            </p>
            <pre className="mt-3 max-h-32 overflow-auto rounded-lg border border-line bg-base-raised/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-soft">
              {live.error}
            </pre>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" size="sm" leadingIcon={<RefreshCw className="size-3.5" />} onClick={() => reloadLive()}>
                Try again
              </Button>
              <Button variant="secondary" size="sm" leadingIcon={<Plug className="size-3.5" />} onClick={() => navigate("settings")}>
                Integration checks
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setMode("demo")}>
                View sample workspace
              </Button>
            </div>
          </div>
          <div className="px-6 py-4 text-[11.5px] leading-relaxed text-muted">
            <p className="mb-2 font-medium text-ink-soft">Common causes</p>
            <ul className="space-y-1.5">
              <li>The app is installed on Jira but the signed-in user cannot browse any projects.</li>
              <li>The app is not installed on Confluence, which only affects knowledge and pages, not Jira data.</li>
              <li>A permission was removed after installation. An administrator can reinstall the app to restore it.</li>
            </ul>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div aria-busy="true" aria-live="polite" role="status">
      <div className="mb-3 flex items-center gap-2.5 rounded-xl border border-line bg-base-raised/60 px-3.5 py-2.5">
        <span className="size-2 animate-pulse rounded-full bg-violet" aria-hidden />
        <div>
          <p className="text-[12px] font-medium text-ink">Retrieving workspace context</p>
          <p className="text-[10.5px] text-muted">
            Reading projects and issues from Jira, connected pages from Confluence, and relationships from Teamwork Graph where
            available.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <MetricSkeleton key={index} />
        ))}
      </div>
      <div className="mt-3 grid gap-3 xl:grid-cols-12">
        <Card className="p-4 xl:col-span-8">
          <Skeleton className="h-4 w-48 rounded" />
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="mt-3.5 flex items-center gap-3">
              <Skeleton className="size-6 rounded-md" />
              <Skeleton className="h-3.5 flex-1 rounded" />
              <Skeleton className="h-3 w-14 rounded" />
              <Skeleton className="h-3 w-10 rounded" />
            </div>
          ))}
        </Card>
        <Card className="p-4 xl:col-span-4">
          <Skeleton className="h-4 w-36 rounded" />
          <Skeleton className="mt-4 h-28 w-full rounded-lg" />
          <Skeleton className="mt-3 h-3 w-full rounded" />
          <Skeleton className="mt-2 h-3 w-3/4 rounded" />
        </Card>
      </div>
    </div>
  );
}

/** Page header plus the live loading or error state, used while live data is unavailable. */
export function LiveGate({
  eyebrow,
  title,
  description,
}: {
  eyebrow: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
}) {
  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <LiveStatus />
    </div>
  );
}

/** Shown above every page when live data loaded only partially. */
export function LiveBanner() {
  const { mode, live, reloadLive } = useApp();
  if (mode !== "live" || live.status !== "ready") return null;
  const warnings = live.warnings;
  if (!live.simulated && warnings.length === 0) return null;
  return (
    <div
      className={cn(
        "animate-enter mb-3 flex flex-wrap items-start gap-2 rounded-xl border px-3.5 py-2.5",
        warnings.length > 0 ? "border-amber/25 bg-amber/[0.05]" : "border-violet/20 bg-violet/[0.05]",
      )}
      role="status"
    >
      {live.simulated ? (
        <>
          <Badge tone="violet">Simulation</Badge>
          <p className="min-w-[200px] flex-1 text-[11px] leading-relaxed text-ink-soft">
            These are sample API responses shown through the live data path, not data from a site. Turn it off in Settings.
          </p>
        </>
      ) : (
        <>
          <Badge tone="amber">Partial data</Badge>
          <div className="min-w-[200px] flex-1 text-[11px] leading-relaxed text-ink-soft">
            <p className="font-medium">Some context could not be retrieved. The rest of the workspace is unaffected.</p>
            <ul className="mt-1 space-y-0.5 text-muted">
              {warnings.slice(0, 3).map((warning) => (
                <li key={warning}>• {warning}</li>
              ))}
            </ul>
          </div>
          <Button size="xs" variant="secondary" leadingIcon={<RefreshCw className="size-3" />} onClick={() => reloadLive()}>
            Retry
          </Button>
        </>
      )}
    </div>
  );
}

/** Compact per-source indicator used by Settings. */
export function SourcePill({ ok, label, empty }: { ok: boolean; label: string; empty?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2/70 px-2 py-1 text-[10.5px] text-ink-soft">
      {ok ? (
        empty ? (
          <AlertTriangle className="size-3 text-amber" aria-hidden />
        ) : (
          <CheckCircle2 className="size-3 text-green" aria-hidden />
        )
      ) : (
        <XCircle className="size-3 text-rose" aria-hidden />
      )}
      {label}
    </span>
  );
}
