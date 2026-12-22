import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { z } from "zod";
import { ArrowLeft, ArrowUpRight, FileSpreadsheet, Printer, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CalculatorCard } from "@/components/calculator/CalculatorCard";
import { RunAudit } from "@/components/calculator/RunAudit";
import { SaveRun } from "@/components/calculator/SaveRun";
import { useAuthSession } from "@/hooks/use-auth-session";
import { supabase } from "@/integrations/supabase/client";
import { CALCULATORS } from "@/lib/calculators/registry";
import { listRuns, readRun, describeRun, emptyFilters, pageSize } from "@/lib/calculators/history";
import {
  exportReportToExcel,
  reportProfile,
  printReport,
  REPORT_DISCLAIMER,
} from "@/lib/analysis/export";

export const Route = createFileRoute("/_authenticated/history")({
  validateSearch: (search: Record<string, unknown>): { run?: string; revise?: boolean } => {
    const parsed = z.string().uuid().safeParse(search["run"]);
    return parsed.success
      ? {
          run: parsed.data,
          ...(search["revise"] === true || search["revise"] === "true" ? { revise: true } : {}),
        }
      : {};
  },
  head: () => ({
    meta: [
      { title: "Calculation history | Qubits Lab Calculator" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: HistoryPage,
});
function HistoryPage() {
  const { user, loading } = useAuthSession();
  const { run } = Route.useSearch();
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-10">
      {user ? (
        <History key={user.id} user={user.id} run={run} />
      ) : loading ? (
        "Loading…"
      ) : (
        <Link to="/auth" search={{ next: "history" }}>
          Sign in to view history
        </Link>
      )}
    </main>
  );
}

function History({ user, run }: { user: string; run: string | undefined }) {
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(0);
  const client = useQueryClient();
  useEffect(() => {
    const channel = supabase
      .channel("history:" + user)
      .on(
        "postgres_changes",
        {
          schema: "public",
          table: "calculation_runs",
          event: "INSERT",
          filter: "user_id=eq." + user,
        },
        () => {
          void client.invalidateQueries({ queryKey: ["calculation-runs", user] });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [client, user]);
  const query = useQuery({
    queryKey: ["calculation-runs", user, "history", filters, page],
    queryFn: () => listRuns(user, filters, page),
    enabled: !run,
    retry: 1,
  });
  if (run) return <Detail key={run} user={user} id={run} />;
  const invalid = !!draft.to && draft.from > draft.to;
  const { data } = query;
  return (
    <>
      <Link to="/dashboard" className="inline-flex items-center gap-2 text-sm text-primary">
        <ArrowLeft size={16} /> Dashboard
      </Link>
      <header className="rounded-3xl bg-linear-to-br from-[#073660] via-[#07588d] to-[#06766f] p-7 text-white">
        <h1 className="text-3xl font-bold">Calculation history</h1>
        <p className="mt-2 text-blue-50">
          View a saved calculation, export a report or start a new run from its inputs.
        </p>
      </header>
      <form
        className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) {
            setFilters(draft);
            setPage(0);
          }
        }}
      >
        <div className="grid gap-4 text-sm font-medium sm:grid-cols-2 lg:grid-cols-6">
          {(["sample", "batch", "from", "to"] as const).map((k) => (
            <label key={k} className="space-y-2">
              <span>
                {{ sample: "Sample ID", batch: "Batch number", from: "From", to: "Through" }[k]}
              </span>
              <Input
                type={k === "from" || k === "to" ? "date" : "text"}
                maxLength={100}
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              />
            </label>
          ))}
          <label className="space-y-2 sm:col-span-2">
            <span>Method</span>
            <select
              className="block h-9 w-full rounded-md border bg-background px-2"
              value={draft.method}
              onChange={(e) => setDraft({ ...draft, method: e.target.value })}
            >
              <option value="">All methods</option>
              {CALCULATORS.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        {invalid && (
          <p role="alert" className="text-destructive">
            The end date must be on or after the start date.
          </p>
        )}
        <div className="flex gap-2">
          <Button disabled={invalid}>Apply filters</Button>
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              setFilters(emptyFilters);
              setDraft(emptyFilters);
              setPage(0);
            }}
          >
            Clear
          </Button>
        </div>
      </form>
      {query.isError ? (
        <div role="alert">
          Could not load history.{" "}
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : !data ? (
        <p role="status">Loading calculations…</p>
      ) : (
        <section className="divide-y rounded-2xl border bg-card shadow-sm">
          <h2 className="p-5 text-lg font-semibold">Saved calculations ({data.count})</h2>
          {!data.items.length && (
            <p className="p-5 text-muted-foreground">
              {Object.values(filters).some(Boolean)
                ? "No matches. Try clearing the filters."
                : "No saved calculations yet."}
            </p>
          )}
          {data.items.map((item) => (
            <Link
              key={item.id}
              to="/history"
              search={{ run: item.id }}
              className="grid items-center gap-3 p-5 hover:bg-muted/60 sm:grid-cols-[1fr_2fr_auto_auto]"
            >
              <div className="break-all">
                <strong className="text-primary">{item.sample_id}</strong>
                <p className="text-sm text-muted-foreground">{item.batch_number ?? "No batch"}</p>
              </div>
              <span className="font-medium">{item.method_title}</span>
              <time className="text-sm text-muted-foreground" dateTime={item.created_at}>
                {new Date(item.created_at).toLocaleString()}
              </time>
              <ArrowUpRight size={17} className="hidden text-primary sm:block" />
            </Link>
          ))}
          {(page > 0 || data.count > pageSize) && (
            <footer className="flex items-center justify-between p-4 text-sm">
              <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
                Previous
              </Button>{" "}
              Page {page + 1} of {Math.ceil(data.count / pageSize)}
              <Button
                variant="outline"
                disabled={(page + 1) * pageSize >= data.count}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </footer>
          )}
        </section>
      )}
    </>
  );
}
function Detail({ user, id }: { user: string; id: string }) {
  const { revise } = Route.useSearch();
  const query = useQuery({
    queryKey: ["calculation-runs", user, "detail", id],
    queryFn: () => readRun(user, id),
    retry: 1,
  });
  const saved = query.data && describeRun(query.data);
  const [copy, setCopy] = useState(false);
  const [error, setError] = useState("");
  const back = (
    <Link to="/history" search={{}} className="inline-flex items-center gap-2 text-sm text-primary">
      <ArrowLeft size={16} /> Calculation history
    </Link>
  );
  if (!saved)
    return (
      <>
        {back}
        <p role="status">
          {query.isPending ? "Loading calculation…" : "This calculation is unavailable."}
        </p>
      </>
    );
  const { report, def, values } = saved;
  async function download(excel: boolean) {
    setError("");
    try {
      if (excel) await exportReportToExcel(report);
      else if (!(await printReport(report, await reportProfile(user))))
        setError("Printing unavailable.");
    } catch {
      setError("Could not export this report. Please try again.");
    }
  }
  return (
    <>
      {back}
      <article className="space-y-6 rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <header>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Saved calculation
          </p>
          <h1 className="mt-2 text-2xl font-bold">{report.title}</h1>
          <p className="text-muted-foreground">{report.reference}</p>
        </header>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void download(false)}>
            <Printer />
            Print / Save PDF
          </Button>
          <Button variant="outline" onClick={() => void download(true)}>
            <FileSpreadsheet />
            Excel
          </Button>
          {def && (
            <Button aria-expanded={copy} onClick={() => setCopy(!copy)}>
              <Copy />
              {copy ? "Close new calculation" : "Reopen as new"}
            </Button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {copy && def && (
          <section className="space-y-3 rounded-xl bg-muted p-4">
            <h2 className="text-xl font-bold">New calculation</h2>
            <p>
              Review the inputs using the current method. Enter a sample ID to save a separate
              record. Exports above always use the original results.
            </p>
            <CalculatorCard
              def={def}
              initialValues={values}
              saveControls={(current) => <SaveRun method={def.id} values={current} />}
            />
          </section>
        )}
        <RunAudit key={String(revise)} revise={!!revise} id={id} user={user} />
        <Fields title="Original record" rows={report.audit} />
        {report.formula && (
          <p className="rounded-lg bg-muted p-4 font-mono text-sm">{report.formula}</p>
        )}
        <div className="grid gap-6 md:grid-cols-2">
          <Fields title="Saved inputs" rows={report.inputs} />
          <Fields title="Saved results" rows={report.outputs} />
        </div>
        {report.verdicts.map((v, i) => (
          <p key={i} className="rounded-lg border p-3 text-sm">
            <strong className="mr-3">{v.status}</strong>
            {v.message}
          </p>
        ))}
        <p className="text-xs text-muted-foreground">{REPORT_DISCLAIMER}</p>
      </article>
    </>
  );
}
function Fields({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section>
      <h2 className="font-bold">{title}</h2>
      <dl className="mt-2 divide-y text-sm">
        {rows.map(([k, v], i) => (
          <div className="flex flex-wrap justify-between gap-2 py-2" key={i}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium [overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
