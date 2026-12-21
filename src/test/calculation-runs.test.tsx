import { it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { snapshot, runRequest } from "@/lib/calculators/snapshot";
import { CALCULATORS } from "@/lib/calculators/registry";
import { SaveRun } from "@/components/calculator/SaveRun";
import { CalculatorCard } from "@/components/calculator/CalculatorCard";
import { recentActivity } from "@/lib/dashboard";
const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/calculators/save.functions", () => ({ saveRun: send }));
afterEach(() => {
  cleanup();
  send.mockReset();
});
const cases: Record<string, Record<string, string>> = {
  "assay-as-is": {
    stdArea: "1000",
    stdWt: "10",
    stdDil: "50",
    stdPurity: "99.5",
    testArea: "1005",
    testWt: "10.05",
    testDil: "50",
  },
  "assay-dried-basis": { assayAsIs: "99.5", water: "0.5" },
  correlation: { areaS1: "970", areaS2: "1000", wtS1: "10", wtS2: "10" },
  rsd: { series: "100, 102", testType: "assay" },
  "potency-assignment": { r1: "99.5", r2: "99.6", r3: "99.4", materialType: "chemical" },
  "solution-weighing": { conc: "1", volume: "100", assay: "99" },
  "serial-dilution": { c1: "10", c2: "1", v2: "100" },
  "vial-subdivision": { totalQty: "8", perVial: "1", validityMonths: "12" },
  "injection-sequence": { samples: "3", systemSuitability: "yes" },
};
it.each(CALCULATORS)("records $id exactly as computed", (def) => {
  const inputs = cases[def.id]!;
  expect(snapshot(def.id, inputs)).toMatchObject({
    inputs,
    ...def.compute(inputs),
    method_reference: def.reference,
  });
});
it("blocks empty, malformed and invalid inputs", () => {
  expect(snapshot("rsd", { series: "1,invalid,3", testType: "assay" })).toBeNull();
  expect(snapshot("rsd", { series: "1,3", testType: "other" })).toBeNull();
  expect(snapshot("serial-dilution", { c1: "0", c2: "1", v2: "1" })).toBeNull();
  expect(snapshot("assay-as-is", {})).toBeNull();
});
it("rejects supplied verdicts and owners", () => {
  const payload = {
    id: crypto.randomUUID(),
    sampleId: "S1",
    batchNumber: null,
    calculatorId: "rsd",
    values: cases["rsd"],
  };
  expect(runRequest.safeParse(payload).success).toBe(true);
  expect(runRequest.safeParse({ ...payload, user_id: "other" }).success).toBe(false);
  expect(runRequest.safeParse({ ...payload, verdicts: [] }).success).toBe(false);
  expect(runRequest.safeParse({ ...payload, sampleId: "  " }).success).toBe(false);
});
it("includes standalone saves in recent activity", () => {
  expect(
    recentActivity(
      [],
      [],
      [{ id: "1", sample_id: "S1", method_title: "Test", created_at: "2026-01-01" }],
    )[0]?.title,
  ).toBe("S1 · Test");
});
const def = CALCULATORS.find((c) => c.id === "injection-sequence")!;
it("keeps the demo read-only", () => {
  render(<CalculatorCard def={def} />);
  expect(screen.queryByText("Save calculation")).toBeNull();
});
it("retries the same request and disables duplicate saves until inputs change", async () => {
  send.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ id: "ok" });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CalculatorCard
        def={def}
        saveControls={(values) => <SaveRun method={def.id} values={values} />}
      />
    </QueryClientProvider>,
  );
  const button = screen.getByText("Save calculation");
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Sample ID"), { target: { value: " S1 " } });
  fireEvent.click(button);
  await screen.findByRole("alert");
  fireEvent.click(button);
  expect(await screen.findByText("Saved")).toBeDisabled();
  expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
  expect(send.mock.calls[0]?.[0].data.sampleId).toBe("S1");
  fireEvent.click(screen.getByText("Reset"));
  expect(screen.getByLabelText("Sample ID")).toHaveValue("");
});
