import { vi, it, expect } from "vitest";
import {
  blank,
  consolidate,
  formatRecord,
  loadRecords,
  type RecordRow,
} from "@/lib/calculators/reports";
import { buildReportHtml, exportReportToExcel } from "@/lib/analysis/export";
const { from, writeFile } = vi.hoisted(() => ({ from: vi.fn(), writeFile: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
vi.mock("xlsx", async (orig) => {
  const x = await orig<typeof import("xlsx")>();
  return { ...x, default: { ...x, writeFile } };
});
const sample: RecordRow = {
  run_reviews: null,
  run_audit: [
    {
      event_id: 1,
      kind: "saved",
      actor_id: "user",
      occurred_at: "2026-12-21T05:57:34Z",
      detail: null,
    },
  ],
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "user",
  created_at: "2026-12-21T05:57:34Z",
  sample_id: "TEST-001",
  batch_number: "BATCH-001",
  calculator_id: "serial-dilution",
  method_title: "Serial dilution",
  formula: "Original formula",
  method_reference: "Original reference",
  analyst_name: "Analyst",
  inputs: { c1: "10", c2: "1", v2: "100" },
  outputs: { v1: 10, diluent: 90 },
  verdicts: [{ status: "pass", message: "Recorded verdict" }],
};
const first = formatRecord(sample);
const make = () => consolidate([first], blank);
it("keeps saved results and verdicts", () => {
  expect(make().outputs[0]?.[1]).toContain("10");
  expect(make().verdicts[0]?.status).toBe("PASS");
});
it("preserves reviewer and comment for the selected version", () => {
  const second = formatRecord({
    ...sample,
    id: "new",
    run_reviews: { state: "rejected", reviewer_id: "reviewer" },
    run_audit: [
      ...sample.run_audit,
      {
        event_id: 2,
        kind: "rejected",
        actor_id: "reviewer",
        occurred_at: sample.created_at,
        detail: "<check>",
      },
    ],
  });
  const report = consolidate([first, second], blank);
  expect(report.audit).toContainEqual(["R1 · Approval", "Not submitted"]);
  expect(report.audit).toContainEqual(["R2 · Reviewer account", "reviewer"]);
  expect(buildReportHtml(report)).toContain("&lt;check&gt;");
});
it("prevents cross-account reports", () =>
  expect(() =>
    consolidate([first, formatRecord({ ...sample, user_id: "other" })], blank),
  ).toThrow());
it("blocks an incomplete audit", () =>
  expect(() => formatRecord({ ...sample, run_audit: [] })).toThrow());
it("blocks missing review data when a decision exists", () =>
  expect(() =>
    formatRecord({ ...sample, run_reviews: { state: "approved", reviewer_id: "b" } }),
  ).toThrow());
it("blocks corrupt results", () =>
  expect(() => formatRecord({ ...sample, outputs: [] })).toThrow());
it("exports a branded workbook", async () => {
  await exportReportToExcel(make());
  expect(writeFile.mock.calls[0]?.[0].Sheets.Report.A1.v).toContain("Qubits");
});
function mock(count: number) {
  const chain = () => vi.fn().mockReturnThis();
  const q = {
    select: chain(),
    eq: chain(),
    gte: chain(),
    lt: chain(),
    order: chain(),
    limit: chain(),
    overrideTypes: vi.fn().mockResolvedValue({ data: [sample], count }),
  };
  from.mockReturnValue(q);
  return q;
}
it("applies exact filters and inclusive day bounds", async () => {
  const q = mock(1);
  const r = await loadRecords("user", {
    sample: " TEST-001 ",
    batch: "BATCH-001",
    from: "2026-12-21",
    to: "2026-12-21",
  });
  expect(r.records).toHaveLength(1);
  expect(q.eq.mock.calls).toEqual([
    ["user_id", "user"],
    ["sample_id", "TEST-001"],
    ["batch_number", "BATCH-001"],
  ]);
  expect(q.lt).toHaveBeenCalledWith("created_at", new Date(2026, 11, 22).toISOString());
});
it("never exports a truncated result", async () => {
  mock(101);
  expect((await loadRecords("user", blank)).records).toEqual([]);
});
it("rejects missing rows", async () => {
  mock(2);
  await expect(loadRecords("user", blank)).rejects.toThrow();
});
it("includes the recorded name, time and receipt in summary exports", () => {
  const record = formatRecord({
    ...sample,
    run_reviews: {
      state: "approved",
      reviewer_id: "b",
      signed_name: "Demo Reviewer",
      signature_id: "receipt-id",
      decided_at: sample.created_at,
    },
    run_audit: [
      ...sample.run_audit,
      {
        event_id: 2,
        kind: "approved",
        actor_id: "b",
        occurred_at: sample.created_at,
        detail: null,
      },
    ],
  });
  const report = consolidate([record], blank);
  expect(report.audit).toContainEqual(["R1 · Signed by", "Demo Reviewer"]);
  expect(report.audit).toContainEqual([
    "R1 · Signed at",
    new Date(sample.created_at).toISOString(),
  ]);
  expect(buildReportHtml(report)).toContain("receipt-id");
});
