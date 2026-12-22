import { it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Reviews from "@/components/dashboard/Reviews";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc,
    channel: () => ({ on: () => ({ subscribe: vi.fn() }) }),
    removeChannel: vi.fn(),
  },
}));
vi.mock("@/lib/calculators/history", () => ({
  emptyFilters: {},
  pageSize: 10,
  listRuns: async () => ({
    items: [
      { id: "run", sample_id: "TEST-001", method_title: "Dilution", created_at: "2026-12-21" },
    ],
    count: 1,
  }),
  describeRun: () => ({
    report: { audit: [], inputs: [], outputs: [["Stock", "10 mL"]], verdicts: [] },
  }),
}));
afterEach(() => {
  cleanup();
  rpc.mockReset();
});
async function mount(role = "reviewer", state = "", reviewer = "me", focus = "") {
  const data = {
    role,
    members: [
      { role: "reviewer", user_id: "me" },
      { role: "admin", user_id: "other" },
    ],
    items: state
      ? [
          {
            run: {
              id: "run",
              user_id: reviewer === "me" ? "other" : "me",
              sample_id: "TEST-001",
              method_title: "Dilution",
            },
            state,
            reviewer_id: reviewer,
            submitted_at: "2026-12-21",
            comment: state === "rejected" ? "Verify input" : null,
            decided_at: state === "rejected" || state === "approved" ? "2026-12-22" : null,
          },
        ]
      : [],
  };
  rpc.mockImplementation(async (name: string) => ({
    data:
      name === "review_labels"
        ? { names: { other: "Demo Reviewer" }, versions: { run: 2 }, superseded: [] }
        : data,
    error: null,
  }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Reviews focus={focus} user="me" />
    </QueryClientProvider>,
  );
  await screen.findByText("Calculation approvals");
}
it("keeps private accounts outside the lab", async () => {
  await mount("private");
  expect(screen.getByText(/Private calculations/)).toBeVisible();
  expect(screen.queryByText("Manage lab members")).toBeNull();
});
it("requires another reviewer", async () => {
  await mount("analyst");
  const btn = await screen.findByText("Submit for review");
  expect(btn).toBeDisabled();
  expect(screen.queryByText("reviewer · me")).toBeNull();
  fireEvent.change(screen.getByLabelText("Assigned reviewer"), { target: { value: "other" } });
  fireEvent.click(btn);
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("review_action", {
      op: "submit",
      target: "run",
      person: "other",
    }),
  );
});
it("requires starting a review", async () => {
  await mount("reviewer", "submitted");
  expect(screen.queryByText("Approve")).toBeNull();
  fireEvent.click(screen.getByText("Start review"));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("review_action", { op: "start", target: "run" }),
  );
});
it("requires a reason for rejection", async () => {
  await mount("reviewer", "under review");
  const btn = screen.getByText("Reject");
  expect(btn).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Reviewer comment"), { target: { value: " redo " } });
  fireEvent.click(btn);
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("review_action", {
      op: "reject",
      target: "run",
      note: "redo",
    }),
  );
  expect(screen.queryByLabelText("Confirm your password")).toBeNull();
});
it("shows the snapshot and allows approval", async () => {
  await mount("reviewer", "under review");
  expect(screen.getByText("10 mL")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Approve"));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("review_action", { op: "approve", target: "run", note: "" }),
  );
  expect(screen.queryByLabelText("Confirm your password")).toBeNull();
});
it("locks completed decisions", async () => {
  await mount("reviewer", "approved");
  expect(screen.queryByText("Approve")).toBeNull();
  expect(screen.queryByText("Reject")).toBeNull();
});
it("hides decision actions from the author", async () => {
  await mount("admin", "under review", "other");
  expect(screen.queryByText("Approve")).toBeNull();
  expect(screen.queryByText("Reject")).toBeNull();
});
it("prevents editing own role", async () => {
  await mount("admin");
  fireEvent.change(screen.getByLabelText("Member account ID"), { target: { value: "me" } });
  expect(screen.getByText("Save role")).toBeDisabled();
});
it("opens a focused rejection and offers the author a revision", async () => {
  await mount("admin", "rejected", "other", "run");
  expect(await screen.findByText(/Rejection reason.*Verify input/)).toBeVisible();
  expect(screen.getByText("Create revision")).toHaveAttribute(
    "href",
    "/history?run=run&revise=true",
  );
  expect(screen.queryByText("Submit for review")).toBeNull();
  expect(await screen.findByText("V2")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Search reviews"), { target: { value: "Demo Reviewer" } });
  expect(screen.getByText("V2")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Review status"), { target: { value: "approved" } });
  expect(screen.getByText("No matching reviews.")).toBeVisible();
  fireEvent.click(screen.getByText("Clear filters"));
  expect(screen.getByText("V2")).toBeVisible();
});
it("keeps revision creation with the owner", async () => {
  await mount("reviewer", "rejected");
  expect(screen.queryByText("Create revision")).toBeNull();
});
