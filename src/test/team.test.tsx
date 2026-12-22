import { vi, afterEach, it, expect } from "vitest";
import { screen, render, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Team from "@/components/dashboard/Team";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc,
    channel: () => ({ on: () => ({ subscribe: vi.fn() }) }),
    removeChannel: vi.fn(),
  },
}));
afterEach(() => {
  cleanup();
  rpc.mockReset();
  vi.restoreAllMocks();
});
function mount(role = "admin", expired = false) {
  const data = {
    role,
    members: [
      { id: "me", role: "admin", email: "a@example.org", pending: 0, started: 0 },
      {
        id: "b",
        role: "reviewer",
        name: "Rani",
        email: "b@example.org",
        job: "QA",
        pending: 3,
        started: 1,
      },
    ],
    events: [],
    invites: [
      {
        id: "i",
        email: "c+test@example.org",
        kind: "analyst",
        expires: expired ? "2001-01-01" : "2099-01-01",
      },
    ],
  };
  rpc.mockResolvedValue({ data, error: null });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Team user="me" />
    </QueryClientProvider>,
  );
}
it("shows workload, filters members and protects the current role", async () => {
  mount();
  expect(await screen.findByText("2 waiting · 1 under review")).toBeVisible();
  expect(screen.queryByLabelText("Role for a@example.org")).toBeNull();
  fireEvent.change(screen.getByLabelText("Search members"), { target: { value: "qa" } });
  expect(screen.queryByText("Your account")).toBeNull();
  expect(screen.getByText("Rani")).toBeVisible();
});
it("creates a normalized invitation and leaves sending to the admin", async () => {
  mount();
  const input = await screen.findByLabelText("Colleague email");
  fireEvent.change(input, { target: { value: "Demo@example.org" } });
  fireEvent.change(screen.getByLabelText("Invitation role"), { target: { value: "reviewer" } });
  fireEvent.click(screen.getByText("Create invitation"));
  await screen.findByText(/Invitation saved/);
  expect(rpc).toHaveBeenCalledWith("lab_team", {
    op: "invite",
    address: "demo@example.org",
    level: "reviewer",
  });
  expect(screen.getByText("Open email draft").getAttribute("href")).toContain(
    "mailto:c%2Btest@example.org?",
  );
});
it("requires role confirmation and sends the previous role", async () => {
  mount();
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.change(await screen.findByLabelText("Role for b@example.org"), {
    target: { value: "inactive" },
  });
  fireEvent.click(screen.getByText("Save role"));
  expect(confirm).toHaveBeenCalledOnce();
  expect(rpc).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Save role"));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("lab_team", {
      op: "role",
      target: "b",
      level: "inactive",
      expected: "reviewer",
    }),
  );
});
it("accepts an invitation without providing the requested role", async () => {
  mount("private");
  fireEvent.click(await screen.findByText("Accept invitation"));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("lab_team", { op: "accept", target: "i" }));
});
it("blocks expired invitations", async () => {
  mount("private", true);
  expect(await screen.findByText("Accept invitation")).toBeDisabled();
});
it.each(["analyst", "reviewer", "inactive"])(
  "keeps the admin directory hidden from %s",
  async (role) => {
    mount(role);
    await screen.findByText("Team management");
    expect(screen.queryByText("Create invitation")).toBeNull();
    expect(screen.queryByText("Rani")).toBeNull();
  },
);
it("offers cancellation to admins", async () => {
  mount();
  fireEvent.click(await screen.findByText("Cancel invitation"));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("lab_team", { op: "cancel", target: "i" }));
});
