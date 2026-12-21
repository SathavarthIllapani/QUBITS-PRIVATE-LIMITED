import { vi, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RunAudit } from "@/components/calculator/RunAudit";
import { auditReport, changes, timeline, type Version } from "@/lib/calculators/audit";
import { runRequest } from "@/lib/calculators/snapshot";
import { buildReportHtml } from "@/lib/analysis/export";
const { rpc, save, navigate } = vi.hoisted(() => ({
  rpc: vi.fn(),
  save: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc,
    channel: () => ({ on: () => ({ subscribe: vi.fn() }) }),
    removeChannel: vi.fn(),
  },
}));
vi.mock("@/lib/calculators/save.functions", () => ({ saveRun: save }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  Link: ({ children }: { children: string }) => <span>{children}</span>,
}));
const sample: Version["run"] = {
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
const event = { actor_id: "author", kind: "saved", occurred_at: sample.created_at, detail: null };
const first = { run: sample, events: [event] };
const next = {
  run: {
    ...sample,
    id: "next",
    inputs: { v2: "100", c1: "10", c2: "2" },
    outputs: { v1: 20, diluent: 80 },
  },
  events: [{ ...event, kind: "revised", detail: "<correction>" }],
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("pairs by key even after reordering", () => {
  const rows = changes(sample, next.run);
  expect(rows).toHaveLength(3);
  expect(rows[0]?.after).toContain("2 mg/mL");
});
it("leaves unchanged values out", () => expect(changes(sample, sample)).toEqual([]));
it("records changes to verdicts", () =>
  expect(changes(sample, { ...sample, verdicts: [] })[0]?.label).toBe("Verdict"));
it("includes actors and escaped reasons in audit exports", () => {
  const report = auditReport([first, next], sample.id);
  expect(JSON.stringify(report.audit)).toContain("Account author");
  expect(buildReportHtml(report)).toContain("&lt;correction&gt;");
  expect(report.outputs[0]?.[1]).toContain("10 mL");
});
it("refuses unavailable reports", () => expect(() => auditReport([first], "missing")).toThrow());
it("does not silently export empty history", async () => {
  rpc.mockResolvedValue({ data: [] });
  await expect(timeline(sample.id)).rejects.toThrow();
});
const payload = {
  id: sample.id,
  calculatorId: sample.calculator_id,
  values: sample.inputs,
  sampleId: "test",
  batchNumber: null,
};
it.each(["  ", "x".repeat(1001), "bad\0text"])("rejects invalid revision reasons", (reason) => {
  expect(
    runRequest.safeParse({ ...payload, revision: { parent: sample.id, reason } }).success,
  ).toBe(false);
});
it("keeps independent saves valid", () => expect(runRequest.safeParse(payload).success).toBe(true));
async function open(data: Version[]) {
  rpc.mockResolvedValue({ data, error: null });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RunAudit user="user" id={sample.id} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("Audit trail & revisions"));
  await screen.findByText("Version 1 · Selected");
}
it("only offers revisions on the newest version", async () => {
  await open([first, next]);
  expect(screen.queryByText("Create revision")).toBeNull();
  expect(screen.getByText(/Open latest/)).toBeVisible();
});
it("requires changed inputs and a reason, then saves a linked copy", async () => {
  await open([first]);
  fireEvent.click(screen.getByText("Create revision"));
  const btn = screen.getByText("Save revision");
  expect(btn).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Reason for revision"), {
    target: { value: "Correction" },
  });
  expect(btn).toBeDisabled();
  const input = screen.getByDisplayValue("1");
  fireEvent.change(input, { target: { value: "2" } });
  expect(btn).toBeEnabled();
  fireEvent.click(btn);
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sampleId: "TEST-001",
        batchNumber: "BATCH-001",
        revision: { parent: sample.id, reason: "Correction" },
      }),
    }),
  );
  await waitFor(() => expect(navigate).toHaveBeenCalled());
});
