import { CALCULATORS, CATEGORY_META } from "@/lib/calculators/registry";
import { supabase } from "@/integrations/supabase/client";

export function findMethods(input: string) {
  const term = input.trim().toLowerCase();
  return CALCULATORS.filter((c) =>
    [c.title, c.id.replaceAll("-", " "), c.summary, CATEGORY_META[c.category].label].some((t) =>
      t.toLowerCase().includes(term),
    ),
  );
}

export function recentActivity(
  analyses: { id: string; file_name: string; status: string; updated_at: string }[],
  reviews: { id: string; created_at: string; analysis_ids: string[] }[],
  runs: { id: string; created_at: string; sample_id: string; method_title: string }[] = [],
) {
  return [
    ...runs.map((r) => ({
      id: "run-" + r.id,
      title: r.sample_id + " · " + r.method_title,
      kind: "Calculation saved",
      date: r.created_at,
      workflow: "calculation" as const,
    })),
    ...analyses.map((a) => ({
      id: "file-" + a.id,
      title: a.file_name,
      kind: a.status === "reviewed" ? "Reviewed" : "Analysed",
      date: a.updated_at,
      workflow: "upload" as const,
    })),
    ...reviews.map((r) => ({
      id: "trend-" + r.id,
      title: "Trend review",
      kind: r.analysis_ids.length + " runs",
      date: r.created_at,
      workflow: "trend" as const,
    })),
  ]
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 5);
}

export async function getDocuments(id: string) {
  const [docs, reviewed] = await Promise.all([
    supabase
      .from("analyses")
      .select("id,file_name,status,updated_at", { count: "exact" })
      .eq("user_id", id)
      .order("updated_at", { ascending: false })
      .limit(5),
    supabase
      .from("analyses")
      .select("id", { count: "exact", head: true })
      .eq("user_id", id)
      .eq("status", "reviewed"),
  ]);
  if (docs.error || reviewed.error || docs.count === null || reviewed.count === null)
    throw new Error("Document history unavailable");
  return { total: docs.count, reviewed: reviewed.count, items: docs.data };
}
export async function getTrends(id: string) {
  const rows = await supabase
    .from("trend_reviews")
    .select("id,created_at,analysis_ids", { count: "exact" })
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .limit(5);
  if (rows.error || rows.count === null) throw new Error("Trend history unavailable");
  return { total: rows.count, items: rows.data };
}

export async function getCalculations(id: string) {
  const rows = await supabase
    .from("calculation_runs")
    .select("id,created_at,sample_id,method_title", { count: "exact" })
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .limit(5);
  if (rows.error || rows.count === null) throw new Error("Saved calculations unavailable");
  return { total: rows.count, items: rows.data };
}
