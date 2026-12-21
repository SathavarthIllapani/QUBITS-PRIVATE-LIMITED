import { afterEach, it, expect, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { DocumentCheck } from "@/components/analysis/DocumentCheck";
import { compareFields, historySuggestion } from "@/lib/analysis/document-check";
import { CALCULATORS } from "@/lib/calculators/registry";
afterEach(cleanup);
const def = CALCULATORS.find((c) => c.id === "serial-dilution")!;
const values = { c1: "10", c2: "2", v2: "100" };
const source = { c1: "10", c2: "1" };
const suggestion = { calculatorId: def.id, values: source, confidence: 0.9, notes: "" };
it("keeps saved corrections on reopen", () =>
  expect(
    historySuggestion({
      status: "reviewed",
      values,
      calculatorId: def.id,
      suggestions: [suggestion],
    }),
  ).toBeNull());
it("uses the suggestion for an unreviewed document", () =>
  expect(
    historySuggestion({
      status: "analyzed",
      values: null,
      calculatorId: null,
      suggestions: [suggestion],
    }),
  ).toEqual(suggestion));
it("distinguishes changes and manual values", () =>
  expect(compareFields(def, source, values).map((r) => r.status)).toEqual([
    "Unchanged",
    "Changed",
    "No suggestion",
  ]));
it("reports blank inputs", () => expect(compareFields(def, source, {})[0]?.status).toBe("Missing"));
it("preserves zero", () =>
  expect(compareFields(def, { c1: "0" }, { c1: "0" })[0]?.status).toBe("Unchanged"));
const props = { def, values, source, filename: "sample.csv", checked: false, onCheck: vi.fn() };
it("disables confirmation for incomplete results", () => {
  render(<DocumentCheck {...props} ready={false} />);
  expect(screen.getByRole("checkbox")).toBeDisabled();
});
it("shows units and accepts explicit verification", () => {
  render(<DocumentCheck {...props} ready />);
  expect(screen.getAllByText(/mg\/mL/)).toHaveLength(2);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(props.onCheck).toHaveBeenCalledWith(true);
});
