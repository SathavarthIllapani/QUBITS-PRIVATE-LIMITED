import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import type { ReportModel } from "@/lib/analysis/export";
import { CALCULATORS } from "./registry";

export type Run = Database["public"]["Tables"]["calculation_runs"]["Row"];
export const emptyFilters = { sample: "", batch: "", method: "", from: "", to: "" };
export type Filters = typeof emptyFilters;
export const pageSize = 10;

export function dayBoundary(day: string, next = false) {
  const date = new Date(day + "T00:00:00");
  if (next) date.setDate(date.getDate() + 1);
  return date.toISOString();
}
export function containsText(text: string) {
  return "%" + text.trim().replace(/[\\%_]/g, "\\$&") + "%";
}
export async function listRuns(user: string, filters: Filters, page: number, drafts = false) {
  let q = supabase
    .from("calculation_runs")
    .select<string, Pick<Run, "id" | "sample_id" | "batch_number" | "method_title" | "created_at">>(
      drafts
        ? "id,sample_id,batch_number,method_title,created_at,run_reviews()"
        : "id,sample_id,batch_number,method_title,created_at",
      { count: "exact" },
    )
    .eq("user_id", user);
  if (drafts) q = q.is("run_reviews", null);
  if (filters.sample.trim()) q = q.ilike("sample_id", containsText(filters.sample));
  if (filters.batch.trim()) q = q.ilike("batch_number", containsText(filters.batch));
  if (filters.method) q = q.eq("calculator_id", filters.method);
  if (filters.from) q = q.gte("created_at", dayBoundary(filters.from));
  if (filters.to) q = q.lt("created_at", dayBoundary(filters.to, true));
  const { data, count, error } = await q
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(page * pageSize, (page + 1) * pageSize - 1);
  if (error || count === null) throw new Error("History unavailable");
  return { items: data, count };
}
export async function readRun(user: string, id: string) {
  const { data, error } = await supabase
    .from("calculation_runs")
    .select("*")
    .eq("user_id", user)
    .eq("id", id)
    .single();
  if (error) throw new Error("Record unavailable");
  return data;
}
export function describeRun(row: Run) {
  const inputs = z.record(z.string(), z.string()).safeParse(row.inputs);
  const outputs = z
    .record(z.string(), z.union([z.string(), z.number(), z.null()]))
    .safeParse(row.outputs);
  const verdicts = z
    .array(z.object({ status: z.string(), message: z.string() }))
    .safeParse(row.verdicts);
  if (!inputs.success || !outputs.success || !verdicts.success) return null;
  const def = CALCULATORS.find((d) => d.id === row.calculator_id);
  const report: ReportModel = {
    reportId: row.id,
    fileBase: "Qubits_" + row.id,
    title: row.method_title,
    reference: row.method_reference,
    formula: row.formula ?? "",
    audit: [
      ["Report ID", row.id],
      ["Sample ID", row.sample_id],
      ["Batch number", row.batch_number ?? "—"],
      ["Analyst", row.analyst_name],
      ["Saved", new Date(row.created_at).toISOString()],
    ],
    inputs: Object.entries(inputs.data).map(([key, value]) => {
      const f = def?.fields.find((field) => field.key === key);
      return [
        f?.label ?? key,
        f?.options?.find((opt) => opt.value === value)?.label ??
          (f?.unit ? value + " " + f.unit : value),
      ];
    }),
    outputs: Object.entries(outputs.data).map(([key, value]) => {
      const out = def?.outputs.find((field) => field.key === key);
      return [
        out?.label ?? key,
        value === null ? "—" : String(value) + (out?.unit ? " " + out.unit : ""),
      ];
    }),
    verdicts: verdicts.data.map((v) => ({ ...v, status: v.status.toUpperCase() })),
  };
  const compatible =
    def &&
    def.fields.length === Object.keys(inputs.data).length &&
    def.fields.every((f) => Object.hasOwn(inputs.data, f.key));
  return { report, values: inputs.data, def: compatible ? def : null };
}
