import { useState, useEffect } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { CalculatorCard } from "./CalculatorCard";
import { SaveRun } from "./SaveRun";
import { auditReport, changes, timeline } from "@/lib/calculators/audit";
import { describeRun } from "@/lib/calculators/history";
import { exportReportToExcel, printReport, reportProfile } from "@/lib/analysis/export";
type Props = { revise?: boolean; user: string; id: string };
export function RunAudit(props: Props) {
  const [open, setOpen] = useState(!!props.revise);
  return (
    <section className="space-y-4 rounded-xl border bg-muted/30 p-4">
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide audit trail" : "Audit trail & revisions"}
      </Button>
      {open && <Panel {...props} />}
    </section>
  );
}
function Panel({ user, id, revise }: Props) {
  const client = useQueryClient(),
    navigate = useNavigate();
  const [edit, setEdit] = useState(!!revise),
    [reason, setReason] = useState(""),
    [error, setError] = useState("");
  const [base, setBase] = useState(0);
  const query = useQuery({
    queryKey: ["run-audit", user, id],
    queryFn: () => timeline(id),
    retry: 1,
  });
  useEffect(() => {
    const ch = supabase
      .channel("audit-" + id)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "run_audit", filter: "owner_id=eq." + user },
        () => void client.invalidateQueries({ queryKey: ["run-audit", user] }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [client, user, id]);
  const chain = query.data;
  const idx = chain?.findIndex((v) => v.run.id === id) ?? -1;
  const run = chain?.[idx]?.run;
  if (query.isPending) return <p role="status">Loading audit trail…</p>;
  if (query.isError || !chain || !run)
    return (
      <p role="alert">
        Audit trail unavailable. <Button onClick={() => void query.refetch()}>Retry</Button>
      </p>
    );
  const saved = describeRun(run);
  const latest = chain[chain.length - 1]!.run;
  const previous = chain[base]?.run;
  const diff = previous ? changes(previous, run) : [];
  async function download(excel: boolean) {
    setError("");
    try {
      const fresh = await query.refetch({ throwOnError: true });
      const report = auditReport(fresh.data!, id);
      if (excel) await exportReportToExcel(report);
      else if (!(await printReport(report, await reportProfile(user)))) throw new Error();
    } catch {
      setError("Unable to export the audit trail. Please retry.");
    }
  }
  return (
    <div className="space-y-4 break-words">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold">
          Version {idx + 1} of {chain.length}
        </h2>
        <Button variant="outline" onClick={() => void download(false)}>
          Audit PDF
        </Button>
        <Button variant="outline" onClick={() => void download(true)}>
          Audit Excel
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p className="text-sm text-muted-foreground">
        Audit exports include all versions and events, with the selected version’s inputs and
        results. Decisions apply only to the version reviewed.
      </p>
      {chain.map(({ run: r, events }, i) => (
        <section className="rounded-lg border bg-card p-4" key={r.id}>
          {i === idx ? (
            <strong>Version {i + 1} · Selected</strong>
          ) : (
            <Link className="font-semibold text-primary" to="/history" search={{ run: r.id }}>
              Open version {i + 1} →
            </Link>
          )}
          {events.map((e) => (
            <div key={e.kind} className="mt-3 border-l-2 border-primary pl-3 text-sm">
              <strong className="capitalize">{e.kind}</strong> ·{" "}
              {new Date(e.occurred_at).toLocaleString()}
              <p className="break-all text-xs text-muted-foreground">Account · {e.actor_id}</p>
              {e.detail && <p className="whitespace-pre-wrap">{e.detail}</p>}
            </div>
          ))}
        </section>
      ))}
      {idx > 0 && (
        <>
          <label>
            Compare selected version with{" "}
            <select
              className="rounded-md border bg-card p-2"
              value={base}
              onChange={(e) => setBase(Number(e.target.value))}
            >
              {chain.slice(0, idx).map((v, i) => (
                <option key={v.run.id} value={i}>
                  Version {i + 1}
                </option>
              ))}
            </select>
          </label>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th>Changed field</th>
                  <th>Version {base + 1}</th>
                  <th>Version {idx + 1}</th>
                </tr>
              </thead>
              <tbody>
                {diff.map((d, i) => (
                  <tr key={i} className="border-t">
                    <th className="py-2 pr-2">{d.label}</th>
                    <td className="pr-2">{d.before}</td>
                    <td className="font-semibold text-primary">{d.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {latest.id !== id ? (
        <Link className="block text-primary" to="/history" search={{ run: latest.id }}>
          Open latest version to revise →
        </Link>
      ) : saved?.def ? (
        <>
          <Button aria-expanded={edit} onClick={() => setEdit(!edit)}>
            {edit ? "Cancel revision" : "Create revision"}
          </Button>
          {edit && (
            <div className="space-y-4">
              <p>
                {run.sample_id} · {run.batch_number ?? "No batch"} · The current method will
                recalculate results. The previous record stays unchanged. Reviewers assigned to this
                version can see the reason.
              </p>
              <label className="block">
                Reason for revision
                <textarea
                  required
                  maxLength={1000}
                  className="mt-1 block w-full rounded-lg border bg-background p-3"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <CalculatorCard
                def={saved.def}
                initialValues={saved.values}
                saveControls={(values) => (
                  <SaveRun
                    method={run.calculator_id}
                    values={values}
                    revision={{
                      parent: id,
                      reason,
                      sample: run.sample_id,
                      batch: run.batch_number,
                      changed: Object.entries(values).some(([k, v]) => saved.values[k] !== v),
                      onSaved: (next) => void navigate({ to: "/history", search: { run: next } }),
                    }}
                  />
                )}
              />
            </div>
          )}
        </>
      ) : (
        <p>This method is no longer compatible with the saved inputs.</p>
      )}
    </div>
  );
}
