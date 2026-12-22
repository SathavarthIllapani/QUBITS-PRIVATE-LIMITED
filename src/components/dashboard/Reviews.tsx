import { Receipt } from "./SignDecision";
import {
  useLabels,
  version,
  reviewerName,
  badge,
  weightWarning,
  type Labels,
} from "@/lib/calculators/review-labels";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { describeRun, emptyFilters, listRuns, pageSize, type Run } from "@/lib/calculators/history";

type Member = { user_id: string; role: "admin" | "analyst" | "reviewer" | "inactive" };
type Item = {
  signed_name?: string | null;
  signature_id?: string | null;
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
export default function Reviews({ user, focus }: { user: string; focus?: string | undefined }) {
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [person, setPerson] = useState("");
  const [member, setMember] = useState("");
  const [role, setRole] = useState("analyst");
  const labels = useLabels(user);
  const [search, find] = useState("");
  const [status, filter] = useState("");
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
    queryFn: () => listRuns(user, emptyFilters, page, true),
    enabled: eligible,
  });
  useEffect(() => {
    const channels = ["lab_members", "run_reviews", "calculation_runs"].map((table) =>
      supabase
        .channel("reviews-" + table + user)
        .on("postgres_changes", { event: "*", schema: "public", table }, () => {
          void client.invalidateQueries({ queryKey: ["review-labels", user] });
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
      for (const scope of ["reports", "team", "review-drafts", "run-audit"])
        void client.invalidateQueries({ queryKey: [scope] });
      if (action.op === "role") {
        setMember("");
        setRole("analyst");
      }
      void client.invalidateQueries({ queryKey: ["lab-inbox", user] });
      if (action.op === "submit") {
        setPage(0);
        void client.invalidateQueries({ queryKey: ["review-drafts", user] });
      }
      void client.invalidateQueries({ queryKey: ["review-labels", user] });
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
  const drafts = runs.data?.items.filter((r) => !submitted.has(r.id)) ?? [];
  const matches = q.items.filter(
    (i) =>
      (!status || i.state === status) &&
      [
        i.run.sample_id,
        i.run.batch_number,
        i.run.method_title,
        i.run.id,
        i.run.analyst_name,
        i.reviewer_id,
        reviewerName(i.reviewer_id, labels.data),
        version(i.run.id, labels.data),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const pending = matches.filter((i) => i.reviewer_id === user && !i.decided_at);
  const others = matches.filter((i) => !pending.includes(i));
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
                    {m.role} · {reviewerName(m.user_id, labels.data)}
                  </option>
                ))}
              </select>
              {runs.isError ? (
                <p role="alert">Unable to load saved calculations.</p>
              ) : !runs.data ? (
                <p>Loading calculations…</p>
              ) : (
                <>
                  {drafts.length === 0 && (
                    <p>{page ? "No drafts on this page." : "No unsubmitted calculations."}</p>
                  )}
                  {drafts.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 border-b pb-3"
                    >
                      <div>
                        <span className={badge("")}>{version(r.id, labels.data)}</span>{" "}
                        {r.sample_id} · {r.batch_number} · {r.method_title}
                        <div className="text-xs text-muted-foreground">
                          {new Date(r.created_at).toLocaleString()} · {r.id}
                        </div>
                      </div>

                      <Button
                        disabled={busy || !reviewers.some((m) => m.user_id === person)}
                        onClick={() => mutation.mutate({ op: "submit", target: r.id, person })}
                      >
                        Submit for review
                      </Button>
                    </div>
                  ))}
                  {(page > 0 || runs.data.count > pageSize) && (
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
      <div className="space-y-3 border-t pt-5">
        <h3 className="font-semibold">Review queue</h3>
        {labels.isError && (
          <p className="text-sm text-amber-800">Version labels unavailable. Showing report IDs.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Input
            className="min-w-48 flex-1"
            aria-label="Search reviews"
            placeholder="Sample, batch, method, reviewer or report ID"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <select
            className={field}
            aria-label="Review status"
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All statuses</option>
            {["submitted", "under review", "approved", "rejected"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            onClick={() => {
              find("");
              filter("");
            }}
          >
            Clear filters
          </Button>
        </div>
        {!matches.length && (search || status) && <p>No matching reviews.</p>}
        {focus && !q.items.some((i) => i.run.id === focus) && <p>This review is unavailable.</p>}
      </div>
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
              <Review
                labels={labels.data}
                focused={focus === item.run.id}
                key={item.run.id}
                item={item}
                user={user}
                busy={busy}
                act={mutation.mutate}
              />
            ))}
          </div>
        );
      })}
    </section>
  );
}
function Review({
  labels,
  focused,
  item,
  user,
  busy,
  act,
}: {
  labels: Labels | undefined;
  focused: boolean;
  item: Item;
  user: string;
  busy: boolean;
  act: (a: Action) => void;
}) {
  const [comment, setComment] = useState("");
  const { run } = item;
  useEffect(() => {
    if (focused) document.getElementById("review-" + run.id)?.scrollIntoView?.({ block: "center" });
  }, [focused, run.id]);
  const warning = weightWarning(run.calculator_id, run.outputs);
  const report = describeRun(run)?.report;
  const assigned = item.reviewer_id === user && run.user_id !== user;
  return (
    <details
      id={"review-" + run.id}
      open={focused || undefined}
      className="rounded-xl border p-4 break-words"
    >
      <summary className="cursor-pointer font-medium">
        <span className={badge("")}>{version(run.id, labels)}</span> {run.sample_id} ·{" "}
        {run.batch_number} · {run.method_title} ·{" "}
        <span className={badge(item.state)}>{item.state}</span>
        {item.state === "rejected" && item.comment && (
          <span className="mt-2 block whitespace-pre-wrap text-sm text-rose-800">
            Rejection reason · {item.comment}
          </span>
        )}
      </summary>
      <div className="mt-4 space-y-3 text-sm">
        <p>Reviewer · {reviewerName(item.reviewer_id, labels)}</p>
        {warning && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">{warning}</p>}
        {item.state === "rejected" && run.user_id === user && (
          <a
            className="inline-block font-semibold text-primary"
            href={"/history?run=" + encodeURIComponent(run.id) + "&revise=true"}
          >
            {labels?.superseded.includes(run.id) ? "View revision history" : "Create revision"}
          </a>
        )}
        <p>
          Submitted {new Date(item.submitted_at).toLocaleString()}{" "}
          {item.started_at && " · Started " + new Date(item.started_at).toLocaleString()}{" "}
          {item.decided_at && " · Decided " + new Date(item.decided_at).toLocaleString()}
        </p>
        {item.state !== "rejected" && item.comment && (
          <p className="whitespace-pre-wrap">Reviewer comment · {item.comment}</p>
        )}
        {item.decided_at && (
          <Receipt
            id={run.id}
            name={item.signed_name}
            receipt={item.signature_id}
            time={item.decided_at}
          />
        )}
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
              <div className="space-y-3">
                <textarea
                  className="w-full rounded-lg border p-3"
                  aria-label="Reviewer comment"
                  placeholder="Comment (required for rejection)"
                  maxLength={1500}
                  disabled={busy}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
                <p className="text-sm">
                  Decisions are final for this version. Your account and the decision time will be
                  recorded.
                </p>
                <div className="flex gap-2">
                  <Button
                    disabled={busy}
                    onClick={() => act({ op: "approve", target: run.id, note: comment.trim() })}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={busy || !comment.trim()}
                    onClick={() => act({ op: "reject", target: run.id, note: comment.trim() })}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </details>
  );
}
