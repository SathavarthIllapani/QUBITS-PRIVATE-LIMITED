import { z } from "zod";
import { CALCULATORS } from "./registry";

const identifier = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((text) => !text.includes("\0"));
export const runRequest = z
  .object({
    id: z.string().uuid(),
    revision: z
      .object({
        parent: z.string().uuid(),
        reason: z
          .string()
          .trim()
          .min(1)
          .max(1000)
          .refine((s) => !s.includes("\0")),
      })
      .strict()
      .optional(),
    sampleId: identifier,
    batchNumber: identifier.nullable(),
    calculatorId: z.string().max(80),
    values: z.record(z.string().max(64), z.string().max(4096)),
  })
  .strict();

export function snapshot(calculatorId: string, values: Record<string, string>) {
  const def = CALCULATORS.find((item) => item.id === calculatorId);
  if (!def || Object.keys(values).length !== def.fields.length) return null;
  for (const field of def.fields) {
    const raw = values[field.key];
    if (typeof raw !== "string" || !raw.trim() || raw.length > 4096) return null;
    if (field.type === "select") {
      if (!field.options?.some((o) => o.value === raw)) return null;
    } else if (field.type === "number") {
      const n = Number(raw);
      if (
        !Number.isFinite(n) ||
        (field.min !== undefined && n < field.min) ||
        (field.max !== undefined && n > field.max)
      )
        return null;
    } else if (
      field.key === "series" &&
      raw.split(/[,;\s]+/).some((v) => !v || !Number.isFinite(Number(v)))
    )
      return null;
  }
  const { outputs, verdicts } = def.compute(values);
  if (
    !def.outputs.every(({ key }) => {
      const v = outputs[key];
      return typeof v === "string"
        ? v.trim().length > 0
        : typeof v === "number" && Number.isFinite(v);
    })
  )
    return null;
  return {
    calculator_id: def.id,
    method_title: def.title,
    method_reference: def.reference,
    formula: def.formula ?? null,
    inputs: values,
    outputs,
    verdicts: verdicts.map((v) => ({ ...v })),
  };
}
