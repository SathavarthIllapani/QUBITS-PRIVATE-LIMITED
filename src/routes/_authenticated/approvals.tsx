import { createFileRoute } from "@tanstack/react-router";
import { useAuthSession } from "@/hooks/use-auth-session";
import Reviews from "@/components/dashboard/Reviews";
export const Route = createFileRoute("/_authenticated/approvals")({
  validateSearch: (s: Record<string, unknown>): { focus?: string } =>
    typeof s["focus"] === "string" ? { focus: s["focus"] } : {},
  head: () => ({
    meta: [
      { title: "Calculation approvals | Qubits Lab Calculator" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});
function Page() {
  const { focus } = Route.useSearch();
  const { user } = useAuthSession();
  return (
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-7">
      <h1 className="sr-only">Calculation approvals</h1>
      {user ? (
        <Reviews key={user.id + (focus ?? "")} focus={focus} user={user.id} />
      ) : (
        <p role="status">Loading…</p>
      )}
    </div>
  );
}
