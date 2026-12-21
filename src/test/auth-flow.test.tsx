import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Route } from "@/routes/auth";

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  signedIn: false,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({ loading: false, user: auth.signedIn ? { id: "test" } : null }),
}));
vi.mock("@/components/auth/TurnstileWidget", () => ({
  TURNSTILE_SITE_KEY: "",
  TurnstileWidget: () => null,
}));

afterEach(() => {
  cleanup();
  auth.signedIn = false;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function openAuth(url: string) {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "auth",
    component: Route.options.component!,
    validateSearch: Route.options.validateSearch!,
  });
  const tools = createRoute({
    getParentRoute: () => root,
    path: "tools",
    component: () => <p>Calculator</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      page,
      tools,
      createRoute({
        getParentRoute: () => root,
        path: "dashboard",
        component: () => <p>Dashboard</p>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  vi.spyOn(Route, "id", "get").mockReturnValue(page.id);
  render(<RouterProvider router={router} />);
  return router;
}

it("opens the signup link and clears the password when leaving signup", async () => {
  openAuth("/auth?mode=signup");
  await screen.findByRole("heading", { name: "Create account" });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "sample" } });
  fireEvent.click(screen.getByText("Back to sign in"));
  await screen.findByRole("heading", { name: "Sign in" });
  expect(screen.getByLabelText("Password")).toHaveValue("");
});
it.each([
  ["trend", "trend"],
  ["upload", "upload"],
  ["dilution-preparation", "dilution-preparation"],
  ["invalid", "assay-potency"],
] as const)("continues to a valid calculator tab from %s", async (input, expected) => {
  auth.signedIn = true;
  const router = openAuth("/auth?workflow=" + input);
  await waitFor(() => expect(router.state.location.href).toBe("/tools?workflow=" + expected));
});
it.each([
  [null, "If that email is registered"],
  [new Error("Failed to fetch"), "reach the sign-in service"],
  [new Error("rate limit"), "Too many attempts"],
] as const)("handles recovery response %s", async (error, message) => {
  auth.resetPasswordForEmail.mockResolvedValueOnce({ error });
  openAuth("/auth?mode=forgot");
  fireEvent.change(await screen.findByLabelText("Email"), {
    target: { value: "test@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Forgot password" }));
  expect(await screen.findByRole("status")).toHaveTextContent(message);
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("test@example.com", {
    redirectTo: window.location.origin + "/reset-password",
  });
});

it("shows a sign-in error without leaving the selected workflow", async () => {
  auth.signInWithPassword.mockResolvedValueOnce({ error: new Error("Invalid login credentials") });
  const router = openAuth("/auth?workflow=trend");
  fireEvent.change(await screen.findByLabelText("Email"), {
    target: { value: "test@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "sample" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Email or password is incorrect.");
  expect(router.state.location.href).toBe("/auth?workflow=trend");
});

it("opens the dashboard after a general sign-in", async () => {
  auth.signedIn = true;
  const router = openAuth("/auth");
  await waitFor(() => expect(router.state.location.href).toBe("/dashboard"));
});
