import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { blank, filterSamples, sampleRuns, saveSample, validate } from "@/lib/samples";
import Samples from "@/components/dashboard/Samples";
import { SaveRun } from "@/components/calculator/SaveRun";
const from = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from,
    channel: () => ({ on: () => ({ subscribe: vi.fn() }) }),
    removeChannel: vi.fn(),
  },
}));
vi.mock("@/lib/calculators/save.functions", () => ({ saveRun: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
const draft = {
  ...blank,
  sample_id: "TEST-001",
  batch_number: "BATCH-001",
  material: "Test material",
};
const row = {
  ...draft,
  id: "abc",
  user_id: "owner",
  created_at: "2026-12-21T10:00:00Z",
  manufactured_on: null,
  expires_on: null,
};
function db() {
  const chain = () => vi.fn().mockReturnThis();
  const q = {
    eq: chain(),
    is: chain(),
    select: chain(),
    order: chain(),
    insert: chain(),
    update: chain(),
    range: vi.fn().mockResolvedValue({ data: [row], count: 1, error: null }),
    single: vi.fn().mockResolvedValue({ data: row, error: null }),
  };
  from.mockReturnValue(q);
  return q;
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("requires an ID and a material", () => {
  expect(validate({ ...draft, material: " " })).toBeTruthy();
  expect(validate({ ...draft, sample_id: " " })).toBeTruthy();
});
it("checks date order", () => {
  expect(validate({ ...draft, manufactured_on: "2026-12-22", expires_on: "2026-12-21" })).toMatch(
    /Expiry/,
  );
  expect(validate(draft)).toBe("");
});
it("rejects arbitrary status values", () =>
  expect(validate({ ...draft, status: "Approved" })).toBeTruthy());
it("leaves ownership to the database and saves absent fields as null", async () => {
  const q = db();
  await saveSample("owner", { ...draft, batch_number: " " });
  expect(q.insert).toHaveBeenCalledWith({
    ...draft,
    batch_number: null,
    manufactured_on: null,
    expires_on: null,
  });
});
it("protects identity on an edit", async () => {
  const q = db();
  await saveSample("owner", { ...draft, status: "On hold" }, row.id);
  expect(q.update).toHaveBeenCalledWith({
    status: "On hold",
    material: draft.material,
    manufactured_on: null,
    expires_on: null,
  });
  expect(q.eq.mock.calls).toEqual([
    ["id", "abc"],
    ["user_id", "owner"],
  ]);
});
it("explains duplicate registrations", async () => {
  const q = db();
  q.single.mockResolvedValue({ error: { code: "23505" } });
  await expect(saveSample("owner", draft)).rejects.toThrow(/already registered/);
});
it("links the exact analyst, sample and batch with pagination", async () => {
  const q = db();
  await sampleRuns(row, 1);
  expect(q.eq.mock.calls).toEqual([
    ["user_id", "owner"],
    ["sample_id", "TEST-001"],
    ["batch_number", "BATCH-001"],
  ]);
  expect(q.range).toHaveBeenCalledWith(10, 19);
});
it("requires an unbatched calculation when batch is empty", async () => {
  const q = db();
  await sampleRuns({ ...row, batch_number: null }, 0);
  expect(q.is).toHaveBeenCalledWith("batch_number", null);
});
it("combines search and workflow filters", () => {
  for (const term of ["test-001", "batch-001", "MATERIAL"])
    expect(filterSamples([row], term, "Registered")).toEqual([row]);
  expect(filterSamples([row], "test", "Completed")).toEqual([]);
});
it("opens the registration form and blocks invalid dates", async () => {
  db();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Samples user="owner" />
    </QueryClientProvider>,
  );
  await screen.findByText("Test material");
  fireEvent.click(screen.getByText("Edit"));
  expect(screen.getByLabelText("Sample ID")).toHaveAttribute("readonly");
  fireEvent.change(screen.getByLabelText(/Manufacturing date/), {
    target: { value: "2026-12-22" },
  });
  fireEvent.change(screen.getByLabelText(/Expiry date/), { target: { value: "2026-12-21" } });
  fireEvent.click(screen.getByText("Save sample"));
  expect(screen.getByRole("alert")).toHaveTextContent("Expiry cannot");
  fireEvent.click(screen.getByText("Cancel"));
  fireEvent.click(screen.getByText("Register sample"));
  expect(screen.getByLabelText("Sample ID")).toHaveValue("");
});
it("fills both identifiers without saving a calculation", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SaveRun samples={[row]} method="serial-dilution" values={{}} />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Use a registered sample"), { target: { value: "abc" } });
  expect(screen.getByLabelText("Sample ID")).toHaveValue("TEST-001");
  expect(screen.getByLabelText(/Batch number/)).toHaveValue("BATCH-001");
  expect(screen.getByText("Save calculation")).toBeDisabled();
});
