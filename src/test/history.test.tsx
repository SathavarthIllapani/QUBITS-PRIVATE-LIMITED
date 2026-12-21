import { vi, expect, it, afterEach } from "vitest";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Route } from "@/routes/_authenticated/history";
import {
  type Run,
  describeRun,
  containsText,
  dayBoundary,
  listRuns,
  emptyFilters,
  readRun,
} from "@/lib/calculators/history";
import { buildReportHtml, exportReportToExcel } from "@/lib/analysis/export";

const { from, writeFile } = vi.hoisted(() => ({ from: vi.fn(), writeFile: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from,
    channel: () => ({ on: () => ({ subscribe: vi.fn() }) }),
    removeChannel: vi.fn(),
  },
}));
vi.mock("@/lib/calculators/save.functions", () => ({ saveRun: vi.fn() }));
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({ user: { id: "user" }, loading: false }),
}));
vi.mock("xlsx", async (importOriginal) => {
  const real = await importOriginal<typeof import("xlsx")>();
  return { ...real, default: { ...real, writeFile }, writeFile };
});
const sample: Run = {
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
function mockQuery() {
  const chain = () => vi.fn().mockReturnThis();
  const q = {
    select: chain(),
    eq: chain(),
    ilike: chain(),
    gte: chain(),
    lt: chain(),
    order: chain(),
    range: vi.fn().mockResolvedValue({
      data: [
        sample,
        {
          ...sample,
          id: "22222222-2222-4222-8222-222222222222",
          calculator_id: "solution-weighing",
          method_title: "Solution weighing",
        },
      ],
      count: 2,
      error: null,
    }),
    single: vi.fn().mockResolvedValue({ data: sample, error: null }),
  };
  from.mockReturnValue(q);
  return q;
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
it("filters and pages only the signed-in analyst's rows", async () => {
  const q = mockQuery();
  await listRuns(
    "user",
    {
      sample: " TEST ",
      batch: "001",
      method: "serial-dilution",
      from: "2026-12-21",
      to: "2026-12-21",
    },
    1,
  );
  expect(q.eq).toHaveBeenCalledWith("user_id", "user");
  expect(q.eq).toHaveBeenCalledWith("calculator_id", "serial-dilution");
  expect(q.ilike).toHaveBeenCalledWith("sample_id", "%TEST%");
  expect(q.ilike).toHaveBeenCalledWith("batch_number", "%001%");
  expect(q.gte).toHaveBeenCalledWith("created_at", new Date(2026, 11, 21).toISOString());
  expect(q.lt).toHaveBeenCalledWith("created_at", new Date(2026, 11, 22).toISOString());
  expect(q.range).toHaveBeenCalledWith(10, 19);
});
it("escapes wildcard characters", () => expect(containsText("QC_5%")).toBe("%QC\\_5\\%%"));
it("includes the whole final local day", () =>
  expect(dayBoundary("2026-12-31", true)).toBe(new Date(2027, 0, 1).toISOString()));
it("distinguishes failed requests from empty history", async () => {
  const q = mockQuery();
  q.range.mockResolvedValue({ error: true, count: null });
  await expect(listRuns("user", emptyFilters, 0)).rejects.toThrow("History unavailable");
});
it("checks ownership and run ID on detail requests", async () => {
  const q = mockQuery();
  await readRun("user", sample.id);
  expect(q.eq.mock.calls).toEqual([
    ["user_id", "user"],
    ["id", sample.id],
  ]);
});
it("reports stored results without recalculating", () => {
  const saved = describeRun({ ...sample, outputs: { v1: 11, diluent: 89 } })!;
  expect(saved.report.outputs[0]?.[1]).toBe("11 mL");
  expect(saved.report.formula).toBe("Original formula");
  expect(saved.report.inputs[0]?.[1]).toBe("10 mg/mL");
  expect(saved.report.verdicts[0]?.status).toBe("PASS");
});
it("keeps retired methods readable without reopening", () => {
  const saved = describeRun({ ...sample, calculator_id: "retired" })!;
  expect(saved.def).toBeNull();
  expect(saved.report.outputs[0]).toEqual(["v1", "10"]);
});
it("rejects malformed data", () => expect(describeRun({ ...sample, inputs: null })).toBeNull());
it("escapes the sample ID for printing", () => {
  const html = buildReportHtml(describeRun({ ...sample, sample_id: "<script>" })!.report);
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("90 mL");
});
it("exports an Excel report with literal sample text and saved results", async () => {
  const report = describeRun({ ...sample, sample_id: "=1+1" })!.report;
  await exportReportToExcel(report);
  const [book, file] = writeFile.mock.calls[0]!;
  expect(file).toBe("Qubits_" + sample.id + ".xlsx");
  expect(Object.values(book.Sheets.Report)).toContainEqual(
    expect.objectContaining({ t: "s", v: "=1+1" }),
  );
  expect(Object.values(book.Sheets.Report)).toContainEqual(expect.objectContaining({ v: "90 mL" }));
});
it("opens one of two matching sample IDs and starts a separate editable calculation", async () => {
  mockQuery();
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "history",
    component: Route.options.component!,
    validateSearch: Route.options.validateSearch!,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ["/history"] }),
  });
  vi.spyOn(Route, "id", "get").mockReturnValue(page.id as string as typeof Route.id);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByText("Solution weighing");
  expect(screen.getAllByText("TEST-001")).toHaveLength(2);
  fireEvent.click(screen.getByText("Serial dilution"));
  await screen.findByText("90 mL");
  expect(router.state.location.search).toEqual({ run: sample.id });
  fireEvent.click(screen.getByText("Reopen as new"));
  expect(screen.getByLabelText("Sample ID")).toHaveValue("");
  fireEvent.change(screen.getByDisplayValue("100"), { target: { value: "200" } });
  expect(screen.getByText("90 mL")).toBeInTheDocument();
  expect(screen.getByText("180.000")).toBeInTheDocument();
});
