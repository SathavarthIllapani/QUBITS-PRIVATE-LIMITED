import { Receipt } from "@/components/dashboard/SignDecision";
import {
  useLabels,
  version,
  badge,
  reviewerName,
  weightWarning,
} from "@/lib/calculators/review-labels";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FileSpreadsheet, Printer, RefreshCw } from "lucide-react";
import { useAuthSession } from "@/hooks/use-auth-session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blank, consolidate, limit, loadRecords } from "@/lib/calculators/reports";
import { printReport, exportReportToExcel, REPORT_DISCLAIMER } from "@/lib/analysis/export";
export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [{ title: "Reports | Qubits Lab Calculator" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});
function Page() {
  const { user } = useAuthSession();
  return user ? <Centre key={user.id} user={user.id} /> : null;
}
function Centre({ user }: { user: string }) {
  const labels = useLabels(user);
  const [draft, setDraft] = useState(blank),
    [scope, setScope] = useState(blank);
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  const q = useQuery({
    queryKey: ["reports", user, scope],
    queryFn: () => loadRecords(user, scope),
    retry: 1,
    gcTime: 0,
    refetchInterval: 60000,
  });
  const invalid = !!draft.to && draft.from > draft.to;
  const dirty = JSON.stringify(draft) !== JSON.stringify(scope);
  const records = dirty || q.isError ? [] : (q.data?.records ?? []);
  const disabled = !records.length || busy || q.isFetching;
  async function download(pdf: boolean) {
    if (disabled) return;
    setBusy(true);
    setFailed(false);
    try {
      const model = consolidate(records, scope);
      if (!(await (pdf ? printReport(model) : exportReportToExcel(model)))) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <header className="rounded-2xl bg-gradient-to-r from-[#09213c] to-teal-700 p-7 text-white">
        <p className="text-xs font-semibold uppercase tracking-widest">Laboratory records</p>
        <h1 className="mt-2 font-display text-3xl font-bold">Reports</h1>
        <p className="mt-2 text-sm">
          Combine your saved calculations by sample and batch. Each revision keeps its own approval
          status.
        </p>
      </header>
      <form
        className="rounded-2xl border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) {
            setScope(draft);
            setFailed(false);
            if (!dirty) void q.refetch();
          }
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(["sample", "batch", "from", "to"] as const).map((k, i) => (
            <label key={k} className="min-w-0 text-sm font-medium">
              {["Sample ID", "Batch number", "Saved from", "Through"][i]}
              <Input
                className="mt-2"
                type={i < 2 ? "text" : "date"}
                placeholder="Exact match"
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button disabled={invalid || busy}>Apply filters</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDraft(blank);
              setScope(blank);
              setFailed(false);
            }}
          >
            Clear
          </Button>
          <span className="text-sm text-muted-foreground">
            {invalid
              ? "Start date must precede or equal the end date."
              : "Dates use local time. IDs are case-sensitive."}
          </span>
        </div>
      </form>
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-xl font-semibold">
            Saved calculations{!dirty && q.data && !q.isError ? " (" + q.data.count + ")" : ""}
          </h2>
          <Button
            variant="outline"
            disabled={dirty || q.isFetching}
            onClick={() => void q.refetch()}
          >
            <RefreshCw />
            Refresh
          </Button>
          <Button disabled={disabled} onClick={() => void download(true)}>
            <Printer />
            Print / Save PDF
          </Button>
          <Button variant="outline" disabled={disabled} onClick={() => void download(false)}>
            <FileSpreadsheet />
            Excel
          </Button>
        </div>
        {failed && <p role="alert">Export failed. Please try again.</p>}
        {dirty ? (
          <p>Apply filters to update the report.</p>
        ) : q.isError ? (
          <p role="alert">Could not load complete records. Refresh to retry.</p>
        ) : !q.data ? (
          <p>Loading records…</p>
        ) : q.data.count > limit ? (
          <p>More than {limit} versions matched. Narrow the filters to export a complete report.</p>
        ) : !records.length ? (
          <p>No saved calculations match these filters.</p>
        ) : (
          records.map(({ row, report, state, reviewer, log }, i) => (
            <article
              key={row.id}
              className="space-y-4 rounded-2xl border bg-card p-5 [overflow-wrap:anywhere]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-primary">
                    R{i + 1} · {version(row.id, labels.data)} · {row.sample_id} ·{" "}
                    {row.batch_number ?? "No batch"}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold">{report.title}</h3>
                </div>
                <span className={badge(state)}>{state}</span>
              </div>
              <p className="text-sm text-muted-foreground">
                {new Date(row.created_at).toLocaleString()} · Analyst {row.analyst_name} · Reviewer
                {reviewer === "Unassigned" ? reviewer : reviewerName(reviewer, labels.data)}
              </p>
              {(state === "approved" || state === "rejected") && (
                <Receipt
                  id={row.id}
                  name={row.run_reviews?.signed_name}
                  time={row.run_reviews?.decided_at}
                  receipt={row.run_reviews?.signature_id}
                />
              )}
              {weightWarning(row.calculator_id, row.outputs) && (
                <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
                  {weightWarning(row.calculator_id, row.outputs)}
                </p>
              )}
              {state === "rejected" && (
                <p className="text-sm text-rose-800">
                  Rejection reason · {row.run_audit.find((a) => a.kind === "rejected")?.detail}
                </p>
              )}
              <dl className="grid gap-3 sm:grid-cols-2">
                {report.outputs.map(([name, value], j) => (
                  <div key={j} className="rounded-xl bg-muted p-3">
                    <dt className="text-sm">{name}</dt>
                    <dd className="font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
              {report.verdicts.length ? (
                report.verdicts.map((v, j) => (
                  <p key={j} className="text-sm">
                    <strong>{v.status}</strong> · {v.message}
                  </p>
                ))
              ) : (
                <p>No verdict recorded</p>
              )}
              <details>
                <summary className="cursor-pointer text-sm font-semibold">
                  Audit history ({log.length})
                </summary>
                {log.map(([kind, value]) => (
                  <p className="mt-2 text-sm" key={kind}>
                    {kind} · {value}
                  </p>
                ))}
              </details>
              <Link
                className="inline-block text-sm font-semibold text-primary"
                to="/history"
                search={{ run: row.id }}
              >
                View original record →
              </Link>
            </article>
          ))
        )}
      </section>
      <p className="text-xs text-muted-foreground">{REPORT_DISCLAIMER}</p>
    </main>
  );
}
