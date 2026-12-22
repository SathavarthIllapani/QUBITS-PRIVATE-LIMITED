import { supabase } from "@/integrations/supabase/client";
import type { ReportModel } from "@/lib/analysis/export";
import { dayBoundary, describeRun, type Run } from "./history";
import { z } from "zod";

export const blank = { sample: "", batch: "", from: "", to: "" };
export type Scope = typeof blank;
export const limit = 100;
const metadata = z.object({
  run_reviews: z
    .object({
      state: z.enum(["submitted", "under review", "approved", "rejected"]),
      reviewer_id: z.string(),
      signed_name: z.string().nullish(),
      signature_id: z.string().nullish(),
      decided_at: z.string().nullish(),
    })
    .nullable(),
  run_audit: z
    .array(
      z.object({
        event_id: z.number(),
        kind: z.string(),
        actor_id: z.string(),
        occurred_at: z.string(),
        detail: z.string().nullable(),
      }),
    )
    .min(1),
});
export type RecordRow = Run & z.infer<typeof metadata> & { previous_run?: string | null };
export function formatRecord(row: RecordRow) {
  const { run_reviews: review, run_audit: events } = metadata.parse(row);
  const report = describeRun(row)?.report;
  if (!report) throw Error("Unreadable calculation");
  const state = review?.state ?? "Not submitted";
  const reviewer = review?.reviewer_id ?? "Unassigned";
  const ordered = events.sort((a, b) => a.event_id - b.event_id);
  if (ordered.at(-1)?.kind !== (review?.state ?? (row.previous_run ? "revised" : "saved")))
    throw Error("Incomplete audit trail");
  report.audit.push(["Approval", state], ["Reviewer account", reviewer]);
  if (review?.signature_id) {
    if (!review.signed_name || !review.decided_at) throw Error("Incomplete signature");
    report.audit.push(
      ["Signed by", review.signed_name],
      ["Signed at", new Date(review.decided_at).toISOString()],
      ["Signature receipt", review.signature_id],
    );
  } else if (state === "approved" || state === "rejected")
    report.audit.push(["Signature", "No electronic signature recorded"]);
  if (row.previous_run) report.audit.push(["Previous report", row.previous_run]);
  const log = ordered.map(
    (e) =>
      [
        e.kind,
        [new Date(e.occurred_at).toISOString(), e.actor_id, e.detail].filter(Boolean).join(" · "),
      ] as [string, string],
  );
  report.audit.push(...log);
  return { row, report, state, reviewer, log };
}
export async function loadRecords(user: string, scope: Scope) {
  let query = supabase
    .from("calculation_runs")
    .select(
      "*,run_reviews(state,reviewer_id,signed_name,signature_id,decided_at),run_audit(event_id,kind,actor_id,occurred_at,detail)",
      { count: "exact" },
    )
    .eq("user_id", user);
  if (scope.sample.trim()) query = query.eq("sample_id", scope.sample.trim());
  if (scope.batch.trim()) query = query.eq("batch_number", scope.batch.trim());
  if (scope.from) query = query.gte("created_at", dayBoundary(scope.from));
  if (scope.to) query = query.lt("created_at", dayBoundary(scope.to, true));
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .limit(limit)
    .overrideTypes<RecordRow[], { merge: false }>();
  if (error || count === null) throw Error("Report unavailable");
  if (count > limit) return { count, records: [] };
  if (data.length !== count || data.some((r) => r.user_id !== user))
    throw Error("Incomplete report");
  return { count, records: data.map(formatRecord) };
}
export function consolidate(records: ReturnType<typeof formatRecord>[], scope: Scope): ReportModel {
  if (
    !records.length ||
    records.length > limit ||
    records.some((r) => r.row.user_id !== records[0]?.row.user_id)
  )
    throw Error("Invalid selection");
  const id = crypto.randomUUID();
  const out: ReportModel = {
    reportId: id,
    fileBase: "Qubits_Lab_" + id,
    title: "Laboratory summary · " + records.length + " saved versions",
    reference:
      "Method references and formulas are listed by run in Record details. Each saved version is counted separately.",
    formula: "",
    audit: [
      ["Summary ID", id],
      ["Generated", new Date().toISOString()],
      ["Sample", scope.sample.trim() || "All"],
      ["Batch", scope.batch.trim() || "All"],
      ["Saved from", scope.from || "Any"],
      ["Through", scope.to || "Any"],
      ["Filter time zone", Intl.DateTimeFormat().resolvedOptions().timeZone],
    ],
    inputs: [],
    outputs: [],
    verdicts: [],
  };
  records.forEach(({ report: r }, i) => {
    const tag = "R" + (i + 1) + " · ";
    out.audit.push(
      [tag + "Method", r.title],
      [tag + "Reference", r.reference],
      [tag + "Formula", r.formula || "—"],
    );
    for (const section of ["audit", "inputs", "outputs"] as const)
      for (const [label, value] of r[section]) out[section].push([tag + label, value]);
    for (const v of r.verdicts.length
      ? r.verdicts
      : [{ status: "NOTE", message: "No verdict recorded" }])
      out.verdicts.push({ status: v.status, message: tag + v.message });
  });
  return out;
}
