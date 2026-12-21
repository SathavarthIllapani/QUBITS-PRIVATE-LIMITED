import { supabase } from "@/integrations/supabase/client";
import { describeRun, type Run } from "./history";
type Event = { actor_id: string; kind: string; occurred_at: string; detail: string | null };
export type Version = { run: Run; events: Event[] };
export async function timeline(id: string) {
  const { data, error } = await supabase.rpc("run_timeline", { selected_id: id });
  if (error || !Array.isArray(data) || !data.length) throw new Error("History unavailable");
  return data as unknown as Version[];
}
export function changes(old: Run, current: Run) {
  const rows: { label: string; before: string; after: string }[] = [];
  for (const group of ["inputs", "outputs"] as const) {
    const a = Object.entries(old[group] as Record<string, unknown>);
    const b = Object.entries(current[group] as Record<string, unknown>);
    const left = describeRun(old)?.report[group],
      right = describeRun(current)?.report[group];
    for (const key of new Set([...a, ...b].map(([k]) => k))) {
      const i = a.findIndex(([k]) => k === key),
        j = b.findIndex(([k]) => k === key);
      if (a[i]?.[1] !== b[j]?.[1])
        rows.push({
          label:
            (group === "inputs" ? "Input · " : "Result · ") +
            (right?.[j]?.[0] ?? left?.[i]?.[0] ?? key),
          before: left?.[i]?.[1] ?? String(a[i]?.[1] ?? "—"),
          after: right?.[j]?.[1] ?? String(b[j]?.[1] ?? "—"),
        });
    }
  }
  if (old.formula !== current.formula)
    rows.push({ label: "Formula", before: old.formula ?? "—", after: current.formula ?? "—" });
  const verdict = (r: Run) =>
    describeRun(r)
      ?.report.verdicts.map((v) => v.status + " " + v.message)
      .join(" · ") || "—";
  if (verdict(old) !== verdict(current))
    rows.push({ label: "Verdict", before: verdict(old), after: verdict(current) });
  return rows;
}
export function auditReport(chain: Version[], id: string) {
  const idx = chain.findIndex((v) => v.run.id === id);
  const saved = chain[idx] && describeRun(chain[idx].run);
  if (!saved) throw new Error("Report unavailable");
  const report = saved.report;
  report.title += " · Audit trail · Selected v" + (idx + 1);
  report.fileBase += "_audit";
  chain.forEach(({ run, events }, i) => {
    const tag = "v" + (i + 1);
    report.audit.push([tag + " report ID", run.id]);
    for (const event of events)
      report.audit.push([
        tag + " · " + event.kind,
        [new Date(event.occurred_at).toISOString(), "Account " + event.actor_id, event.detail]
          .filter(Boolean)
          .join(" · "),
      ]);
    const prior = chain[i - 1];
    if (prior)
      for (const row of changes(prior.run, run))
        report.audit.push([tag + " · " + row.label, row.before + " → " + row.after]);
  });
  return report;
}
