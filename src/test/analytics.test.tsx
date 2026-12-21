import { it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Analytics from "@/components/dashboard/Analytics";
import {
  outcome,
  groupRows,
  csv,
  points,
  exportSummary,
  loadRows,
  table,
  type Row,
} from "@/lib/calculators/analytics";
const { from, writeFile } = vi.hoisted(() => ({ from: vi.fn(), writeFile: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: () => null,
}));
vi.mock("xlsx", async (importOriginal) => {
  const real = await importOriginal<typeof import("xlsx")>();
  return { ...real, default: { ...real, writeFile }, writeFile };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const sample: Row = {
  id: "1",
  created_at: "2026-11-17T09:00:00Z",
  sample_id: "TEST-001",
  batch_number: "BATCH-001",
  calculator_id: "serial-dilution",
  method_title: "Serial dilution",
  outputs: { v1: 10, diluent: 90 },
  verdicts: [{ status: "pass" }],
};
const other: Row = {
  ...sample,
  id: "2",
  created_at: "2026-12-17T09:00:00Z",
  calculator_id: "solution-weighing",
  method_title: "Solution weighing",
  outputs: { weightMg: 1000000 },
  verdicts: [{ status: "info" }],
};
const rows = [sample, other];
it("counts two methods for a shared sample only once each", () => {
  expect(groupRows(rows, "Sample")).toEqual([
    { label: "TEST-001", total: 2, Pass: 1, Review: 0, Fail: 0, Unrated: 1 },
  ]);
});
it("groups a missing batch separately", () => {
  expect(groupRows([...rows, { ...other, batch_number: null }], "Batch")).toHaveLength(2);
});
it("orders months and uses local dates", () => {
  expect(groupRows([other, sample], "Month").map((g) => g.label)).toEqual(["2026-11", "2026-12"]);
  expect(
    groupRows([{ ...sample, created_at: new Date(2026, 11, 1, 0, 1).toISOString() }], "Month")[0]
      ?.label,
  ).toBe("2026-12");
});
it("prioritizes fail over warnings and passes", () =>
  expect(outcome([{ status: "pass" }, { status: "fail" }, { status: "warn" }])).toBe("Fail"));
it("treats a warning with a pass as review", () =>
  expect(outcome([{ status: "warn" }, { status: "pass" }])).toBe("Review"));
it("keeps missing or unknown statuses unrated", () => {
  for (const input of [null, [], [{ status: "unknown" }], [{ status: "info" }]])
    expect(outcome(input)).toBe("Unrated");
});
it("keeps mg and mL separate and uses the primary output", () => {
  expect(points(rows, "serial-dilution")?.data.map((p) => p.value)).toEqual([10]);
  expect(points(rows, "solution-weighing")?.data.map((p) => p.value)).toEqual([1000000]);
  expect(points(rows, "")).toBeNull();
});
it("does not turn absent outputs into zero", () => {
  expect(
    points(
      [
        { ...sample, outputs: {} },
        { ...sample, outputs: { v1: 0 } },
      ],
      "serial-dilution",
    )?.data.map((p) => p.value),
  ).toEqual([0]);
});
it("quotes CSV text and guards against spreadsheet formulas", () => {
  expect(csv(table([{ ...sample, sample_id: '=5,"x"' }], "Sample"))).toContain('"\'=5,""x"""');
});
it("writes three sheets for the same selection", async () => {
  await exportSummary(rows, "Sample", true);
  const book = writeFile.mock.calls[0]?.[0];
  expect(book.SheetNames).toEqual(["Month", "Sample", "Batch"]);
  expect(book.Sheets.Sample.B2.v).toBe(2);
  expect(book.Sheets.Month.B2.v).toBe(1);
});
function mockDB() {
  const chain = () => vi.fn().mockReturnThis();
  const q = {
    select: chain(),
    eq: chain(),
    gte: chain(),
    lt: chain(),
    order: chain(),
    abortSignal: chain(),
    range: vi.fn().mockReturnValue({ data: rows, count: 2, error: null, abortSignal: chain() }),
  };
  from.mockReturnValue(q);
  return q;
}
it("scopes every page to the analyst and paginates even with lower server limits", async () => {
  const q = mockDB();
  q.range
    .mockReturnValueOnce({ data: [sample], count: 2, error: null })
    .mockReturnValueOnce({ data: [other], count: 2, error: null });
  expect(await loadRows("uid", "2026-11-01", "2026-12-31")).toEqual(rows);
  expect(q.eq.mock.calls).toEqual([
    ["user_id", "uid"],
    ["user_id", "uid"],
  ]);
  expect(q.range.mock.calls[1]).toEqual([1, 500]);
  expect(q.lt).toHaveBeenCalledWith("created_at", new Date(2027, 0, 1).toISOString());
});
it("never presents partial results on query error", async () => {
  const q = mockDB();
  q.range
    .mockReturnValueOnce({ data: [sample], count: 2, error: null })
    .mockReturnValueOnce({ data: null, count: null, error: true });
  await expect(loadRows("uid", "", "")).rejects.toThrow();
});
it("updates the dashboard on method and batch selection and clears filters", async () => {
  mockDB();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Analytics user="user" />
    </QueryClientProvider>,
  );
  await screen.findByText("Inspect matching runs (2)");
  fireEvent.change(screen.getByLabelText("Method"), { target: { value: "serial-dilution" } });
  expect(screen.getByText("Inspect matching runs (1)")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Batch" }));
  expect(screen.getByText("CSV by batch")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Batch number"), { target: { value: "MISSING" } });
  expect(screen.getByText(/No saved calculations/)).toBeVisible();
  fireEvent.click(screen.getByText("Clear filters"));
  expect(screen.getByText("Inspect matching runs (2)")).toBeVisible();
});
