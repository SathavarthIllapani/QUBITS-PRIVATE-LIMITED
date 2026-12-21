import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Route } from "@/routes/_authenticated/profile";
import type { ReactNode } from "react";

const db = vi.hoisted(() => ({
  single: vi.fn(),
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  signedIn: true,
  removeChannel: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({
    loading: false,
    user: db.signedIn
      ? { id: "analyst", email: "sample@example.com", email_confirmed_at: "2026-01-01" }
      : null,
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => db,
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: db.removeChannel,
  },
}));
const data = { display_name: "Sample Analyst", job_title: null, organization: "Lab A" };
function show() {
  const Page = Route.options.component!;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  db.signedIn = true;
  db.single.mockResolvedValue({ data, error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("does not query a profile for a signed out visitor", () => {
  db.signedIn = false;
  show();
  expect(screen.getByText(/Sign in to view/)).toBeVisible();
  expect(db.single).not.toHaveBeenCalled();
});
it("shows the signed in analyst and leaves email read-only", async () => {
  show();
  expect(await screen.findByText("Sample Analyst")).toBeVisible();
  expect(db.eq).toHaveBeenCalledWith("id", "analyst");
  expect(screen.getByText("Email verified")).toBeVisible();
  fireEvent.click(screen.getByText("Edit profile"));
  expect(screen.queryByDisplayValue("sample@example.com")).toBeNull();
  fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "  " } });
  expect(screen.getByText("Save changes")).toBeDisabled();
  fireEvent.click(screen.getByText("Cancel"));
  expect(db.update).not.toHaveBeenCalled();
});
it("saves trimmed fields for the current user and refreshes the summary", async () => {
  show();
  fireEvent.click(await screen.findByText("Edit profile"));
  db.single.mockResolvedValue({ data: { ...data, job_title: "Analyst" }, error: null });
  fireEvent.change(screen.getByLabelText("Job title"), { target: { value: " Analyst " } });
  fireEvent.click(screen.getByText("Save changes"));
  expect(await screen.findByText("Profile saved.")).toBeVisible();
  expect(screen.getByText("Analyst")).toBeVisible();
  expect(db.update).toHaveBeenCalledWith(
    expect.objectContaining({ ...data, job_title: "Analyst" }),
  );
  expect(db.eq.mock.calls[1]).toEqual(["id", "analyst"]);
});
it("keeps edits available after a failed update", async () => {
  show();
  fireEvent.click(await screen.findByText("Edit profile"));
  db.single.mockResolvedValueOnce({ data: null, error: new Error("offline") });
  fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "Lab B" } });
  fireEvent.click(screen.getByText("Save changes"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t save");
  expect(screen.getByDisplayValue("Lab B")).toBeVisible();
});
