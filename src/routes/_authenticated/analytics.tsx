import { createFileRoute } from "@tanstack/react-router";
import { useAuthSession } from "@/hooks/use-auth-session";
import Analytics from "@/components/dashboard/Analytics";
export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({
    meta: [
      { title: "Calculation analytics | Qubits Lab Calculator" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});
function Page() {
  const { user } = useAuthSession();
  return (
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-7">
      <h1 className="sr-only">Calculation analytics</h1>
      {user ? <Analytics key={user.id} user={user.id} /> : <p role="status">Loading…</p>}
    </div>
  );
}
