import { useEffect, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { UserPlus, Users, Mail, History } from "lucide-react";
type Action = { op: string; target?: string; address?: string; level?: string; expected?: string };
type Data = {
  role: string;
  members: {
    id: string;
    role: string;
    name: string | null;
    email: string | null;
    job: string | null;
    org: string | null;
    pending: number;
    started: number;
  }[];
  invites: { id: string; email: string; kind: string; expires: string }[];
  events: { id: number; actor: string | null; subject: string; action: string; happened: string }[];
};
const panel = "space-y-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6";
const field = "h-10 rounded-lg border bg-background px-3 text-sm capitalize";
const roles = ["analyst", "reviewer", "admin", "inactive"];
async function call(action: Action) {
  const { data, error } = await supabase.rpc("lab_team", action);
  if (error) throw error;
  return data;
}
export default function Team({ user }: { user: string }) {
  const client = useQueryClient();
  const [email, setEmail] = useState(""),
    [role, setRole] = useState("analyst"),
    [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["team", user],
    queryFn: async () => (await call({ op: "list" })) as unknown as Data,
    gcTime: 0,
    retry: 1,
    refetchInterval: 30000,
  });
  useEffect(() => {
    const channels = ["lab_members", "lab_team_events", "run_reviews"].map((table) =>
      supabase
        .channel("team-" + user + table)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          () => void client.invalidateQueries({ queryKey: ["team", user] }),
        )
        .subscribe(),
    );
    return () => channels.forEach((c) => void supabase.removeChannel(c));
  }, [client, user]);
  const change = useMutation({
    mutationFn: call,
    onSettled: async (_, error, a) => {
      if (!error && a.op === "invite") setEmail("");
      await Promise.all(
        ["team", "reviews", "review-labels", "review-drafts", "lab-inbox"].map((key) =>
          client.invalidateQueries({ queryKey: [key, user] }),
        ),
      );
    },
  });
  const d = q.data;
  if (q.isError)
    return (
      <div className="p-8" role="alert">
        Team unavailable. Check your connection and database setup.{" "}
        <Button onClick={() => void q.refetch()}>Retry</Button>
      </div>
    );
  if (!d)
    return (
      <p className="p-8" role="status">
        Loading team…
      </p>
    );
  const admin = d.role === "admin",
    busy = change.isPending;
  const identify = (id: string | null) => {
    const m = d.members.find((x) => x.id === id);
    return m?.email || m?.name || id || "System";
  };
  const members = d.members.filter((m) =>
    [m.name, m.email, m.job, m.org, m.role]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-7 sm:px-7">
      <header className="rounded-2xl bg-gradient-to-r from-slate-950 via-sky-900 to-teal-700 p-7 text-white">
        <div className="flex items-center gap-2 text-sm">
          <Users size={18} /> Laboratory workspace
        </div>
        <h1 className="my-2 text-3xl font-bold">Team management</h1>
        <p>
          Your access · <strong className="capitalize">{d.role}</strong>
        </p>
      </header>
      {change.isError && (
        <p role="alert" className="text-red-700">
          Change failed. Check the address, pending invitations and your permissions. Refresh before
          retrying.
        </p>
      )}
      {change.isSuccess && (
        <p role="status" className="text-teal-800">
          {change.variables.op === "invite"
            ? "Invitation saved. Open the email draft below and send it from your mail app."
            : "Team updated."}
        </p>
      )}
      {admin && (
        <>
          <div className="grid grid-cols-3 gap-3">
            {[
              ["Active members", d.members.filter((m) => m.role !== "inactive").length],
              ["Reviewers", d.members.filter((m) => m.role === "reviewer").length],
              ["Pending reviews", d.members.reduce((n, m) => n + m.pending, 0)],
            ].map(([label, count]) => (
              <div key={label} className="rounded-xl border bg-card p-3 sm:p-5">
                <p className="text-sm text-muted-foreground">{label}</p>
                <strong className="text-2xl">{count}</strong>
              </div>
            ))}
          </div>
          <form
            className={panel}
            onSubmit={(e) => {
              e.preventDefault();
              change.mutate({ op: "invite", address: email.trim().toLowerCase(), level: role });
            }}
          >
            <h2 className="flex items-center gap-2 text-xl font-semibold">
              <UserPlus size={20} />
              Invite a colleague
            </h2>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                required
                type="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-label="Colleague email"
                placeholder="colleague@example.com"
                disabled={busy}
              />
              <select
                className={field}
                aria-label="Invitation role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              >
                <option value="analyst">Analyst</option>
                <option value="reviewer">Reviewer</option>
              </select>
              <Button disabled={busy || !email.trim()}>Create invitation</Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Valid for seven days. The recipient must sign in with the verified address and accept
              here. Send the email yourself after creating the invitation.
            </p>
          </form>
        </>
      )}
      {(admin || d.role === "private") && (
        <section className={panel}>
          <h2 className="text-xl font-semibold">Invitations</h2>
          {!d.invites.length && (
            <p>
              {admin
                ? "No invitations."
                : "No active invitations for your verified email. Ask your lab administrator for access."}
            </p>
          )}
          {d.invites.map((i) => {
            const expired = Date.parse(i.expires) <= Date.now();
            const url = window.location.origin + "/team";
            const body =
              "You are invited to join Qubits as " +
              i.kind +
              ". Sign in or register with this email address, verify it and open Team management to accept before " +
              new Date(i.expires).toUTCString() +
              ".\n" +
              url;
            return (
              <div key={i.id} className="flex flex-wrap items-center gap-3 border-t pt-4">
                <div className="mr-auto break-all">
                  <strong>{i.email}</strong> · {i.kind}
                  <p className="text-sm">
                    {expired ? "Expired" : "Expires"} {new Date(i.expires).toLocaleString()}
                  </p>
                </div>
                {admin ? (
                  <>
                    {!expired && (
                      <a
                        className="flex gap-2 font-medium text-primary"
                        href={
                          "mailto:" +
                          encodeURIComponent(i.email).replace("%40", "@") +
                          "?subject=Qubits%20lab%20invitation&body=" +
                          encodeURIComponent(body)
                        }
                      >
                        <Mail size={18} />
                        Open email draft
                      </a>
                    )}
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() => change.mutate({ op: "cancel", target: i.id })}
                    >
                      Cancel invitation
                    </Button>
                  </>
                ) : (
                  <Button
                    disabled={busy || expired}
                    onClick={() => change.mutate({ op: "accept", target: i.id })}
                  >
                    Accept invitation
                  </Button>
                )}
              </div>
            );
          })}
        </section>
      )}
      {admin ? (
        <>
          <section className={panel}>
            <h2 className="text-xl font-semibold">Members and assignments</h2>
            <Input
              aria-label="Search members"
              placeholder="Search by name, email, job, organisation or role"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <p className="text-sm text-muted-foreground">
              Inactive members lose lab access. Pending assignments wait until reviewer or admin
              access is restored. Private records remain available to their owner.
            </p>
            {!members.length && <p>No matching members.</p>}
            {members.map((m) => (
              <div key={m.id + m.role} className="flex flex-wrap items-center gap-4 border-t py-4">
                <div className="min-w-0 flex-1 basis-52 break-words">
                  <strong>{m.name || m.email || m.id}</strong>{" "}
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold capitalize text-slate-800">
                    {m.role}
                  </span>
                  {m.name && <p className="text-sm">{m.email}</p>}
                  <p className="text-sm text-muted-foreground">
                    {[m.job, m.org].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="text-sm">
                  {m.pending - m.started} waiting · {m.started} under review
                </div>
                {m.id === user ? (
                  <span className="text-sm font-medium">Your account</span>
                ) : (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const level = String(new FormData(e.currentTarget).get("role"));
                      if (
                        level !== m.role &&
                        window.confirm(
                          "Change " +
                            identify(m.id) +
                            " from " +
                            m.role +
                            " to " +
                            level +
                            "?" +
                            (level === "admin"
                              ? " This grants membership and role management."
                              : ""),
                        )
                      )
                        change.mutate({ op: "role", target: m.id, expected: m.role, level });
                    }}
                  >
                    <select
                      name="role"
                      aria-label={"Role for " + identify(m.id)}
                      className={field}
                      defaultValue={m.role}
                    >
                      {roles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <Button variant="outline" disabled={busy}>
                      Save role
                    </Button>
                  </form>
                )}
              </div>
            ))}
          </section>
          <section className={panel}>
            <h2 className="flex items-center gap-2 text-xl font-semibold">
              <History size={20} />
              Team activity
            </h2>
            <p className="text-sm text-muted-foreground">
              Most recent 100 changes since team tracking began
            </p>
            {!d.events.length && <p>No changes yet.</p>}
            {d.events.map((e) => (
              <div className="break-words border-t pt-3" key={e.id}>
                <strong>{identify(e.subject)}</strong> · {e.action}
                <p className="text-sm text-muted-foreground">
                  {new Date(e.happened).toLocaleString()} · {identify(e.actor)}
                </p>
              </div>
            ))}
          </section>
        </>
      ) : (
        d.role !== "private" && (
          <section className={panel}>
            {d.role === "inactive"
              ? "Your lab access is inactive. Contact your administrator."
              : "Only administrators manage membership. Open Approvals to see your assignments."}
          </section>
        )
      )}
    </div>
  );
}
