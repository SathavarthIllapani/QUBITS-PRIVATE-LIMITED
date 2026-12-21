import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { describeRun, emptyFilters, listRuns, pageSize, type Run } from "@/lib/calculators/history";

type Member = { user_id: string; role: "admin" | "analyst" | "reviewer" | "inactive" };
type Item = {
  run: Run;
  reviewer_id: string;
  state: "submitted" | "under review" | "approved" | "rejected";
  submitted_at: string;
  started_at: string | null;
  decided_at: string | null;
  comment: string | null;
};
type Queue = { role: Member["role"] | "private"; members: Member[]; items: Item[] };
type Action = {
  op: "list" | "role" | "submit" | "start" | "approve" | "reject";
  target?: string;
  person?: string;
  note?: string;
};
const field = "rounded-lg border bg-background px-3 py-2 text-sm max-w-full";
async function request(action: Action) {
  const { data, error } = await supabase.rpc("review_action", action);
  if (error || !data) throw new Error("Review unavailable");
  return data;
}
export default function Reviews({ user }: { user: string }) {
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [person, setPerson] = useState("");
  const [member, setMember] = useState("");
  const [role, setRole] = useState("analyst");
  const key = ["reviews", user];
  const queue = useQuery({
    queryKey: key,
    queryFn: async () => (await request({ op: "list" })) as unknown as Queue,
    refetchInterval: 30000,
    gcTime: 0,
  });
  const q = queue.data;
  const eligible = q?.role === "admin" || q?.role === "reviewer" || q?.role === "analyst";
  const runs = useQuery({
    queryKey: ["review-drafts", user, page],
    queryFn: () => listRuns(user, emptyFilters, page),
    enabled: eligible,
  });
  useEffect(() => {
    const channels = ["lab_members", "run_reviews", "calculation_runs"].map((table) =>
      supabase
        .channel("reviews-" + table + user)
        .on("postgres_changes", { event: "*", schema: "public", table }, () => {
          void client.invalidateQueries({ queryKey: ["reviews", user] });
          void client.invalidateQueries({ queryKey: ["review-drafts", user] });
        })
        .subscribe(),
    );
    return () => {
      channels.forEach((ch) => void supabase.removeChannel(ch));
    };
  }, [user, client]);
  const mutation = useMutation({
    mutationFn: request,
    onSuccess: async (_, action) => {
      if (action.op === "role") {
        setMember("");
        setRole("analyst");
      }
      void client.invalidateQueries({ queryKey: ["lab-inbox", user] });
      await client.invalidateQueries({ queryKey: key });
    },
  });
  if (queue.isError)
    return (
      <p role="alert">
        Could not load approvals. <Button onClick={() => void queue.refetch()}>Retry</Button>
      </p>
    );
  if (!q) return <p role="status">Loading reviews…</p>;
  const reviewers = q.members.filter(
    (m) => m.user_id !== user && (m.role === "admin" || m.role === "reviewer"),
  );
  const submitted = new Set(q.items.map((i) => i.run.id));
  const pending = q.items.filter((i) => i.reviewer_id === user && !i.decided_at);
  const others = q.items.filter((i) => !pending.includes(i));
  const busy = mutation.isPending;
  return (
    <section className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="text-xl font-bold">Calculation approvals</h2>
        <span className="capitalize text-primary">{q.role}</span>
      </div>
      <p className="text-sm text-muted-foreground break-all">Your account ID · {user}</p>
      {mutation.isError && (
        <p role="alert">
          Change failed. Check the account ID, role and current review status.{" "}
          <Button onClick={() => void queue.refetch()}>Refresh</Button>
        </p>
      )}
      {mutation.isSuccess && (
        <p role="status" className="text-green-700">
          Change saved.
        </p>
      )}
      {q.role === "admin" && (
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">Manage lab members</summary>
          <p className="my-3 text-sm">
            Verify the account ID with your colleague before granting access. Inactive reviewers
            lose access to assignments. Pending work will wait until access is restored.
          </p>
          {q.members.map((m) => (
            <p className="break-all text-sm" key={m.user_id}>
              {m.user_id} · {m.role}
            </p>
          ))}
          <form
            className="mt-4 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate({ op: "role", person: member.trim(), note: role });
            }}
          >
            <Input
              className="max-w-sm"
              aria-label="Member account ID"
              placeholder="Member account ID"
              required
              value={member}
              onChange={(e) => setMember(e.target.value)}
            />
            <select
              className={field}
              aria-label="Lab role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {["analyst", "reviewer", "inactive"].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <Button disabled={busy || !member.trim() || member.trim() === user}>Save role</Button>
          </form>
        </details>
      )}
      {!eligible ? (
        <p>
          Private calculations remain available. Ask your lab administrator to enrol this account
          for reviews.
        </p>
      ) : (
        <>
          <h3 className="font-semibold">Drafts · saved calculations</h3>
          {!reviewers.length ? (
            <p>No other reviewer available. An administrator must enrol a separate reviewer.</p>
          ) : (
            <>
              <p className="text-sm">
                Submitting shares this saved report, including analyst and sample details, with the
                selected reviewer. Decisions are final and do not change calculated verdicts.
              </p>
              <select
                className={field}
                aria-label="Assigned reviewer"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
              >
                <option value="">Choose reviewer</option>
                {reviewers.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.role} · {m.user_id}
                  </option>
                ))}
              </select>
              {runs.isError ? (
                <p role="alert">Unable to load saved calculations.</p>
              ) : !runs.data ? (
                <p>Loading calculations…</p>
              ) : (
                <>
                  {runs.data.items.length === 0 && <p>No saved calculations yet.</p>}
                  {runs.data.items.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 border-b pb-3"
                    >
                      <div>
                        {r.sample_id} · {r.batch_number} · {r.method_title}
                        <div className="text-xs text-muted-foreground">
                          {new Date(r.created_at).toLocaleString()} · {r.id}
                        </div>
                      </div>
                      {submitted.has(r.id) ? (
                        <span>Already submitted</span>
                      ) : (
                        <Button
                          disabled={busy || !reviewers.some((m) => m.user_id === person)}
                          onClick={() => mutation.mutate({ op: "submit", target: r.id, person })}
                        >
                          Submit for review
                        </Button>
                      )}
                    </div>
                  ))}
                  {runs.data.count > pageSize && (
                    <div className="flex gap-2">
                      <Button disabled={!page} onClick={() => setPage(page - 1)}>
                        Previous
                      </Button>
                      <Button
                        disabled={(page + 1) * pageSize >= runs.data.count}
                        onClick={() => setPage(page + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {(
        [
          ["Awaiting my review", pending],
          ["My submissions & completed reviews", others],
        ] as const
      ).map(([title, rows]) => {
        const items = rows;
        return (
          <div key={String(title)} className="space-y-3">
            <h3 className="font-semibold">
              {String(title)} ({items.length})
            </h3>
            {items.map((item) => (
              <Review key={item.run.id} item={item} user={user} busy={busy} act={mutation.mutate} />
            ))}
          </div>
        );
      })}
    </section>
  );
}
function Review({
  item,
  user,
  busy,
  act,
}: {
  item: Item;
  user: string;
  busy: boolean;
  act: (a: Action) => void;
}) {
  const [note, setNote] = useState("");
  const { run } = item;
  const report = describeRun(run)?.report;
  const assigned = item.reviewer_id === user && run.user_id !== user;
  return (
    <details className="rounded-xl border p-4 break-words">
      <summary className="cursor-pointer font-medium">
        {run.sample_id} · {run.method_title} ·{" "}
        <span className="capitalize text-primary">{item.state}</span>
      </summary>
      <div className="mt-4 space-y-3 text-sm">
        <p>Reviewer · {item.reviewer_id}</p>
        <p>
          Submitted {new Date(item.submitted_at).toLocaleString()}{" "}
          {item.started_at && " · Started " + new Date(item.started_at).toLocaleString()}{" "}
          {item.decided_at && " · Decided " + new Date(item.decided_at).toLocaleString()}
        </p>
        {item.comment && <p className="whitespace-pre-wrap">Reviewer comment · {item.comment}</p>}
        {!report ? (
          <p role="alert">Report unreadable. Review blocked.</p>
        ) : (
          <>
            <p>
              {report.reference} · {report.formula}
            </p>
            {[...report.audit, ...report.inputs, ...report.outputs].map(([label, value], i) => (
              <div key={i} className="flex flex-wrap justify-between gap-2 border-b pb-1">
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
            {report.verdicts.map((v, i) => (
              <p key={i}>
                {v.status} · {v.message}
              </p>
            ))}
            {assigned && item.state === "submitted" && (
              <Button disabled={busy} onClick={() => act({ op: "start", target: run.id })}>
                Start review
              </Button>
            )}
            {assigned && item.state === "under review" && (
              <>
                <textarea
                  className={field + " w-full"}
                  aria-label="Reviewer comment"
                  placeholder="Comment (required for rejection)"
                  maxLength={1500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    disabled={busy}
                    onClick={() => act({ op: "approve", target: run.id, note: note.trim() })}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={busy || !note.trim()}
                    onClick={() => act({ op: "reject", target: run.id, note: note.trim() })}
                  >
                    Reject
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </details>
  );
}
