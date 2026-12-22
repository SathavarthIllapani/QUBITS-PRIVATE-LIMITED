vi.mock("@/components/dashboard/Notifications", () => ({
  NotificationBell: () => null,
  PendingTasks: () => null,
}));
import { afterEach, it, expect, vi } from "vitest";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { LabShell } from "@/components/site/LabShell";
import { labDestination, activeSection } from "@/lib/lab-destination";
import { routeTree } from "@/routeTree.gen";
import { QueryClient } from "@tanstack/react-query";
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({ loading: false, user: { id: "test", email: "demo@example.com" } }),
}));
afterEach(cleanup);
it.each(["team", "reports", "samples", "analytics", "approvals"])(
  "protects /%s and supports return after login",
  (page) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/" + page).map((m) => m.routeId)).toEqual([
      "__root__",
      "/_authenticated",
      "/_authenticated/" + page,
    ]);
    expect(labDestination(page)).toBe(page);
  },
);
it.each(["https://example.org", "//evil", "profile?admin", "unknown"])(
  "ignores an invalid destination %s",
  (v) => expect(labDestination(v)).toBeUndefined(),
);
it.each(["/", "/auth", "/demo", "/formulas"])("keeps %s outside the lab", (path) => {
  const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
  expect(router.matchRoutes(path).some((m) => m.routeId === "/_authenticated")).toBe(false);
});
it("groups both calculator categories", () => {
  for (const v of ["assay-potency", "dilution-preparation", null])
    expect(activeSection("/tools/", v)).toBe("/tools");
});
async function mount() {
  const root = createRootRoute({ component: LabShell });
  const children = [
    "dashboard",
    "samples",
    "analytics",
    "reports",
    "team",
    "approvals",
    "history",
    "profile",
    "tools",
  ].map((path) =>
    createRoute({ getParentRoute: () => root, path, component: () => <p>Page {path}</p> }),
  );
  const router = createRouter({
    routeTree: root.addChildren(children),
    history: createMemoryHistory({ initialEntries: ["/dashboard"] }),
  });
  render(<RouterProvider router={router} />);
  await screen.findByText("Page dashboard");
  return router;
}
it("marks only the active workflow and switches between tools", async () => {
  const router = await mount();
  const nav = screen.getByRole("navigation");
  for (const [name, workflow] of [
    ["Upload & analyse", "upload"],
    ["Trend review", "trend"],
    ["Calculators", "assay-potency"],
  ] as const) {
    const link = within(nav).getByText(name);
    fireEvent.click(link);
    await waitFor(() => expect(router.state.location.searchStr).toContain("workflow=" + workflow));
    await waitFor(() => expect(link).toHaveAttribute("aria-current", "page"));
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  }
});
it("closes mobile navigation on selection", async () => {
  await mount();
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  const sheet = await screen.findByRole("dialog");
  fireEvent.click(within(sheet).getByText("Samples & batches"));
  await screen.findByText("Page samples");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
it("uses Overview when the workspace is displayed at the root", () => {
  expect(activeSection("/", undefined)).toBe("/dashboard");
});
it("keeps the breadcrumb and sidebar in sync on the dashboard", async () => {
  await mount();
  expect(within(screen.getByRole("banner")).getByText("Overview")).toBeVisible();
  expect(within(screen.getByRole("navigation")).getByText("Overview")).toHaveAttribute(
    "aria-current",
    "page",
  );
});
