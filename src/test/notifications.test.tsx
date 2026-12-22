import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NotificationBell, PendingTasks } from "@/components/dashboard/Notifications";
const db = vi.hoisted(() => ({
  rpc: vi.fn(),
  removeChannel: vi.fn(),
  listeners: new Map<string, () => void>(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    ...db,
    channel: () => ({
      on: (_: string, { table }: { table: string }, cb: () => void) => {
        db.listeners.set(table, cb);
        return { subscribe: () => table };
      },
    }),
  },
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    search,
  }: {
    search?: { focus?: string };
    to: string;
    children: React.ReactNode;
  }) => (
    <a data-focus={search?.focus} href={to}>
      {children}
    </a>
  ),
}));
const make = (kind: string, read = false) => ({
  kind,
  read,
  id: kind,
  key: "k-" + kind,
  label: "Test " + kind,
  expiry: ["soon", "expired", "today"].includes(kind) ? "2026-12-31" : null,
});
let rows: ReturnType<typeof make>[];
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  rows = [make("submitted"), make("approved"), make("soon", true)];
  db.rpc.mockImplementation(async (name, args) => {
    if (name === "lab_inbox") return { data: rows };
    rows = rows.map((r) => (args.notice_keys.includes(r.key) ? { ...r, read: true } : r));
    return { error: null };
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function mount() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}
    >
      <NotificationBell user="a" />
      <PendingTasks user="a" />
    </QueryClientProvider>,
  );
}
async function open() {
  fireEvent.click(await screen.findByLabelText(/Notifications, /));
}
it("keeps read tasks visible and decisions in the bell", async () => {
  mount();
  expect((await screen.findByText("Review requested")).closest("a")).toHaveAttribute(
    "href",
    "/approvals",
  );
  expect(screen.getByText("Review requested").closest("a")).toHaveAttribute(
    "data-focus",
    "submitted",
  );
  expect(screen.getByText("Sample expires soon").closest("a")).toHaveAttribute("href", "/samples");
  expect(screen.getByText("Sample expires soon").closest("a")).toHaveAttribute(
    "data-focus",
    "soon",
  );
  expect(screen.queryByText("Calculation approved")).toBeNull();
});
it("marks one without completing the assignment", async () => {
  mount();
  await open();
  fireEvent.click(screen.getAllByText("Mark as read")[0]!);
  await screen.findByLabelText("Notifications, 1 unread");
  expect(screen.getAllByText("Review requested")).toHaveLength(2);
});
it("sends only visible unread keys", async () => {
  mount();
  await open();
  fireEvent.click(screen.getByText("Mark all as read"));
  await screen.findByLabelText("Notifications, 0 unread");
  expect(db.rpc).toHaveBeenCalledWith("read_lab_notices", {
    notice_keys: ["k-submitted", "k-approved"],
  });
});
it("shows empty state", async () => {
  rows = [];
  mount();
  await open();
  expect(screen.getByText("No notifications yet.")).toBeVisible();
});
it("refreshes on changes and closes channels", async () => {
  const view = mount();
  await screen.findByText("Review requested");
  rows = [make("today")];
  db.listeners.get("lab_samples")!();
  await screen.findByText("Sample expires today");
  view.unmount();
  await waitFor(() => expect(db.removeChannel).toHaveBeenCalledTimes(4));
});
it("expands tasks without including rejection decisions", async () => {
  rows = ["expired", "soon", "today", "under review", "rejected"].map((k) => make(k));
  mount();
  fireEvent.click(await screen.findByText("View all (4)"));
  expect(screen.getByText("Review in progress")).toBeVisible();
  await open();
  expect(screen.getByText("Calculation rejected")).toBeVisible();
});
it("offers retry on failure", async () => {
  db.rpc.mockResolvedValue({ error: true });
  mount();
  await screen.findByText("Unable to load. Retry");
  expect(screen.queryByText(/No pending/)).toBeNull();
});
