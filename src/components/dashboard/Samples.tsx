import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  blank,
  filterSamples,
  sampleRuns,
  saveSample,
  statuses,
  useSamples,
  validate,
  type Sample,
} from "@/lib/samples";
const select = "block h-10 rounded-lg border bg-background px-3 text-sm";
export default function Samples({ user, focus }: { user: string; focus?: string | undefined }) {
  const query = useSamples(user);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [active, open] = useState(focus ?? "");
  const [editing, edit] = useState<Sample | null | undefined>();
  const [notice, say] = useState("");
  const [limit, show] = useState(12);
  const rows = filterSamples(query.data ?? [], search, status)
    .slice()
    .sort((a, b) => Number(b.id === focus) - Number(a.id === focus));
  function start(entry: Sample | null) {
    edit(entry);
    say("");
  }
  return (
    <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
          <ClipboardList className="text-primary" />
          Samples &amp; batches
        </h2>
        {editing === undefined && (
          <Button onClick={() => start(null)}>
            <Plus />
            Register sample
          </Button>
        )}
      </div>
      {editing !== undefined ? (
        <Editor
          user={user}
          initial={editing}
          cancel={() => edit(undefined)}
          done={(s) => {
            edit(undefined);
            setSearch(s.sample_id);
            setStatus("");
            show(12);
            open(s.id);
            say("Sample saved.");
          }}
        />
      ) : (
        <>
          {notice && (
            <p role="status" className="text-sm text-teal-700">
              {notice}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Input
              type="search"
              aria-label="Search samples"
              className="min-w-0 flex-1 basis-56"
              placeholder="Search sample ID, batch or material"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                show(12);
              }}
            />
            <select
              className={select}
              aria-label="Filter by status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                show(12);
              }}
            >
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <Button
              variant="outline"
              onClick={() => {
                setSearch("");
                setStatus("");
                show(12);
                say("");
              }}
            >
              Clear filters
            </Button>
          </div>
          {query.isError ? (
            <p role="alert">
              Could not load samples.{" "}
              <Button variant="outline" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </p>
          ) : query.isPending ? (
            <p role="status">Loading samples…</p>
          ) : !rows.length ? (
            <p className="rounded-xl bg-muted p-5 text-sm">
              {query.data.length
                ? "No samples match these filters."
                : "Register a sample to get started. Use the same sample ID and batch as a saved calculation to see it here."}
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {rows.length} matching registrations · Status tracks work progress only.
              </p>
              <div className="divide-y">
                {rows.slice(0, limit).map((s) => (
                  <article
                    key={s.id}
                    className={"space-y-4 py-4 " + (s.id === focus ? "bg-blue-50 px-3" : "")}
                  >
                    <div className="grid items-center gap-4 text-sm sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_auto_auto]">
                      <div className="break-words">
                        <h3 className="font-semibold text-primary">
                          {s.sample_id} · {s.batch_number ?? "No batch"}
                        </h3>
                        <p>{s.material}</p>
                      </div>
                      <div className="text-muted-foreground">
                        <p>Manufactured {s.manufactured_on ?? "—"}</p>
                        <p>Expires {s.expires_on ?? "—"}</p>
                      </div>
                      <span
                        className={
                          "w-fit rounded-full px-3 py-1 text-xs font-semibold " +
                          (s.status === "On hold"
                            ? "bg-amber-100 text-amber-900"
                            : s.status === "Completed"
                              ? "bg-teal-100 text-teal-900"
                              : "bg-blue-100 text-blue-900")
                        }
                      >
                        {s.status}
                      </span>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => start(s)}>
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          aria-expanded={active === s.id}
                          onClick={() => open(active === s.id ? "" : s.id)}
                        >
                          {active === s.id ? "Hide runs" : "View runs"}
                        </Button>
                      </div>
                    </div>
                    {active === s.id && <Runs entry={s} />}
                  </article>
                ))}
              </div>
              {rows.length > limit && (
                <Button variant="outline" onClick={() => show(limit + 12)}>
                  Show more
                </Button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
function Editor({
  user,
  initial,
  cancel,
  done,
}: {
  user: string;
  initial: Sample | null;
  cancel: () => void;
  done: (s: Sample) => void;
}) {
  const client = useQueryClient();
  const [d, set] = useState(
    initial
      ? {
          sample_id: initial.sample_id,
          batch_number: initial.batch_number ?? "",
          material: initial.material,
          manufactured_on: initial.manufactured_on ?? "",
          expires_on: initial.expires_on ?? "",
          status: initial.status,
        }
      : blank,
  );
  const [problem, setProblem] = useState("");
  const mutation = useMutation({
    mutationFn: () => saveSample(user, d, initial?.id),
    onSuccess: async (row) => {
      client.setQueryData<Sample[]>(["samples", user], (old) => [
        row,
        ...(old ?? []).filter((s) => s.id !== row.id),
      ]);
      void client.invalidateQueries({ queryKey: ["lab-inbox", user] });
      await client.invalidateQueries({ queryKey: ["samples", user] });
      done(row);
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const issue = validate(d);
        setProblem(issue);
        if (!issue && !mutation.isPending) mutation.mutate();
      }}
    >
      <p className="mb-4 text-sm text-muted-foreground">
        Sample ID and batch are permanent. Both must match saved calculations exactly, including
        case. Leave batch empty for unbatched runs.
      </p>
      <fieldset
        disabled={mutation.isPending}
        className="grid gap-4 rounded-xl bg-muted/50 p-4 text-sm font-medium sm:grid-cols-2 lg:grid-cols-3"
      >
        {(["sample_id", "batch_number", "material", "manufactured_on", "expires_on"] as const).map(
          (k) => (
            <label key={k} className="min-w-0 space-y-2">
              <span>
                {
                  {
                    sample_id: "Sample ID",
                    batch_number: "Batch / lot (optional)",
                    material: "Product or material",
                    manufactured_on: "Manufacturing date (optional)",
                    expires_on: "Expiry date (optional)",
                  }[k]
                }
              </span>
              <Input
                className="bg-background"
                type={k.endsWith("_on") ? "date" : "text"}
                maxLength={k === "material" ? 160 : 100}
                required={k === "sample_id" || k === "material"}
                readOnly={!!initial && (k === "sample_id" || k === "batch_number")}
                value={d[k]}
                onChange={(e) => {
                  setProblem("");
                  set({ ...d, [k]: e.target.value });
                }}
              />
            </label>
          ),
        )}
        <label className="space-y-2">
          <span>Status</span>
          <select
            className={select + " w-full"}
            value={d.status}
            onChange={(e) => set({ ...d, status: e.target.value })}
          >
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </fieldset>
      {(problem || mutation.error) && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {problem || mutation.error?.message}
        </p>
      )}
      <div className="mt-4 flex gap-3">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save sample"}
        </Button>
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
function Runs({ entry }: { entry: Sample }) {
  const [page, setPage] = useState(0);
  const q = useQuery({
    queryKey: ["calculation-runs", entry.user_id, "sample", entry.id, page],
    queryFn: () => sampleRuns(entry, page),
    retry: 1,
  });
  return (
    <div className="space-y-2 rounded-xl bg-muted/50 p-4 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>Linked calculations {q.data && "(" + q.data.count + ")"}</strong>
        <Link
          className="font-medium text-primary hover:underline"
          to="/tools"
          search={{ workflow: "assay-potency" }}
        >
          Open calculator →
        </Link>
      </div>
      {q.isError ? (
        <p role="alert">
          History unavailable.{" "}
          <Button variant="outline" onClick={() => void q.refetch()}>
            Retry
          </Button>
        </p>
      ) : q.isPending ? (
        <p>Loading…</p>
      ) : (
        <>
          {!q.data.count && (
            <p>
              No matching calculations. Choose this sample under “Use a registered sample” in the
              calculator.
            </p>
          )}
          {q.data.data.map((r) => (
            <Link
              key={r.id}
              className="flex flex-wrap justify-between gap-2 border-t py-2 text-primary hover:underline"
              to="/history"
              search={{ run: r.id }}
            >
              <span>{r.method_title}</span>
              <time dateTime={r.created_at}>{new Date(r.created_at).toLocaleString()}</time>
            </Link>
          ))}
          {q.data.count > 10 && (
            <div className="flex justify-between">
              <Button disabled={!page} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button disabled={(page + 1) * 10 >= q.data.count} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
