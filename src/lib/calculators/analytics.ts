import { supabase } from "@/integrations/supabase/client";
import { dayBoundary, type Run } from "./history";
import { CALCULATORS } from "./registry";

export type Row = Pick<
  Run,
  | "id"
  | "created_at"
  | "sample_id"
  | "batch_number"
  | "method_title"
  | "calculator_id"
  | "verdicts"
  | "outputs"
>;
export const outcomes = ["Pass", "Fail", "Review", "Unrated"] as const;
export type Group = "Month" | "Sample" | "Batch";
export function outcome(verdicts: Run["verdicts"]): (typeof outcomes)[number] {
  if (!Array.isArray(verdicts)) return "Unrated";
  const statuses = verdicts.map((v) =>
    v && typeof v === "object" && !Array.isArray(v) ? v["status"] : null,
  );
  if (statuses.includes("fail")) return "Fail";
  if (statuses.includes("warn")) return "Review";
  if (statuses.some((s) => s !== "pass" && s !== "info")) return "Unrated";
  return statuses.includes("pass") ? "Pass" : "Unrated";
}
export async function loadRows(user: string, from: string, to: string, signal?: AbortSignal) {
  const rows: Row[] = [];
  const size = 500;
  for (;;) {
    let q = supabase
      .from("calculation_runs")
      .select("id,created_at,sample_id,batch_number,method_title,calculator_id,verdicts,outputs", {
        count: "exact",
      })
      .eq("user_id", user);
    if (from) q = q.gte("created_at", dayBoundary(from));
    if (to) q = q.lt("created_at", dayBoundary(to, true));
    const request = q
      .order("created_at")
      .order("id")
      .range(rows.length, rows.length + size - 1);
    if (signal) request.abortSignal(signal);
    const { data, error, count } = await request;
    if (error || count === null || (!data.length && count > rows.length))
      throw new Error("Unable to load calculations");
    rows.push(...data);
    if (rows.length >= count) return rows;
  }
}
export function monthOf(iso: string) {
  const date = new Date(iso);
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
}
export function groupRows(rows: Row[], by: Group) {
  const groups = new Map<
    string | null,
    { label: string; total: number; Pass: number; Fail: number; Review: number; Unrated: number }
  >();
  for (const row of rows) {
    const key =
      by === "Month" ? monthOf(row.created_at) : by === "Sample" ? row.sample_id : row.batch_number;
    const entry = groups.get(key) ?? {
      label: key ?? "— (no batch)",
      total: 0,
      Pass: 0,
      Fail: 0,
      Review: 0,
      Unrated: 0,
    };
    entry.total++;
    entry[outcome(row.verdicts)]++;
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}
export function points(rows: Row[], method: string) {
  const field = CALCULATORS.find((d) => d.id === method)?.outputs.find((o) => o.primary);
  if (!field) return null;
  const data = rows.flatMap((r) => {
    const obj = r.outputs;
    const value = obj && typeof obj === "object" && !Array.isArray(obj) ? obj[field.key] : null;
    return r.calculator_id === method && typeof value === "number" && Number.isFinite(value)
      ? [{ value, label: r.sample_id + " · " + new Date(r.created_at).toLocaleString() }]
      : [];
  });
  return { label: field.label + (field.unit ? " (" + field.unit + ")" : ""), data };
}
export function table(rows: Row[], by: Group) {
  return [
    [by, "Runs", ...outcomes],
    ...groupRows(rows, by).map((g) => [g.label, g.total, ...outcomes.map((k) => g[k])]),
  ];
}
export function csv(rows: (string | number)[][]) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((value) => {
            const text = String(value);
            const safe =
              typeof value === "string" && /^(?:[\t\r\n]|\s*[=+@-])/.test(text) ? "'" + text : text;
            return '"' + safe.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n")
  );
}
export async function exportSummary(rows: Row[], by: Group, excel: boolean) {
  if (excel) {
    const mod = await import("xlsx");
    const x = (mod as unknown as { default?: typeof mod }).default ?? mod;
    const book = x.utils.book_new();
    for (const key of ["Month", "Sample", "Batch"] as const) {
      const sheet = x.utils.aoa_to_sheet(table(rows, key));
      sheet["!cols"] = [{ wch: 30 }, ...Array(5).fill({ wch: 14 })];
      x.utils.book_append_sheet(book, sheet, key);
    }
    x.writeFile(book, "Qubits-analytics.xlsx");
  } else {
    const url = URL.createObjectURL(
      new Blob([csv(table(rows, by))], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "Qubits-by-" + by + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
