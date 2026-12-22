import { createFileRoute } from "@tanstack/react-router";
import { useAuthSession } from "@/hooks/use-auth-session";
import Team from "@/components/dashboard/Team";
export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({
    meta: [
      { title: "Team management | Qubits Lab Calculator" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});
function Page() {
  const { user } = useAuthSession();
  return user ? <Team key={user.id} user={user.id} /> : <p role="status">Loading…</p>;
}
