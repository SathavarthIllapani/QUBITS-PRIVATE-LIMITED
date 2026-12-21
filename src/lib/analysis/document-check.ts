import type { CalculatorDef } from "@/lib/calculators/registry";
import type { AnalysisDTO } from "./types";

export function historySuggestion(
  entry: Pick<AnalysisDTO, "status" | "values" | "calculatorId" | "suggestions">,
) {
  return entry.status === "reviewed" && entry.values && entry.calculatorId
    ? null
    : (entry.suggestions[0] ?? null);
}
export function compareFields(
  def: CalculatorDef,
  source: Record<string, string>,
  current: Record<string, string>,
) {
  return def.fields.map((field) => {
    const raw = source[field.key]?.trim() ?? "";
    const value = current[field.key]?.trim() ?? "";
    const label = (v: string) => field.options?.find((o) => o.value === v)?.label ?? (v || "—");
    const status = !value
      ? "Missing"
      : !raw
        ? "No suggestion"
        : raw === value
          ? "Unchanged"
          : "Changed";
    return {
      key: field.key,
      label: field.label + (field.unit ? " (" + field.unit + ")" : ""),
      raw: label(raw),
      value: label(value),
      status,
    };
  });
}
