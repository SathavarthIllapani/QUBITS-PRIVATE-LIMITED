import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  loadRows,
  points,
  groupRows,
  exportSummary,
  outcomes,
  outcome,
  type Group,
} from "@/lib/calculators/analytics";

const colours = { Pass: "#087665", Fail: "#bd3549", Review: "#b96a08", Unrated: "#64748b" };
const empty = { from: "", to: "", sample: "", batch: "", method: "" };
export default function Analytics({ user }: { user: string }) {
  const [filter, set] = useState(empty);
  const [by, group] = useState<Group>("Month");
  const [error, setError] = useState(false);
  const { from, to, method } = filter;
  const invalid = !!to && from > to;
  const query = useQuery({
    queryKey: ["calculation-runs", user, "analytics", from, to],
    queryFn: ({ signal }) => loadRows(user, from, to, signal),
    enabled: !invalid,
    retry: 1,
  });
  const methods = new Map(query.data?.map((r) => [r.calculator_id, r.method_title]));
  const matches = (text: string, term: string) =>
    text.toLowerCase().includes(term.trim().toLowerCase());
  const rows = (query.data ?? []).filter(
    (r) =>
      (!method || r.calculator_id === method) &&
      matches(r.sample_id, filter.sample) &&
      matches(r.batch_number ?? "", filter.batch),
  );
  const groups = groupRows(rows, by);
  const months = by === "Month" ? groups : groupRows(rows, "Month");
  const series = points(rows, method);
  async function download(excel: boolean) {
    setError(false);
    try {
      await exportSummary(rows, by, excel);
    } catch {
      setError(true);
    }
  }
  return (
    <section
      className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
      aria-label="Calculation analytics"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-semibold">Calculation analytics</h2>
        <Link className="text-sm font-semibold text-primary hover:underline" to="/history">
          Calculation history →
        </Link>
      </header>
      <div className="grid gap-3 text-sm font-medium sm:grid-cols-2 lg:grid-cols-6">
        {(["from", "to", "sample", "batch"] as const).map((k) => (
          <label className="min-w-0 space-y-1" key={k}>
            <span>
              {{ from: "From", to: "Through", sample: "Sample ID", batch: "Batch number" }[k]}
            </span>
            <Input
              type={k === "from" || k === "to" ? "date" : "search"}
              value={filter[k]}
              onChange={(e) => set({ ...filter, [k]: e.target.value })}
            />
          </label>
        ))}
        <label className="min-w-0 space-y-1 sm:col-span-2">
          <span>Method</span>
          <select
            className="block h-9 w-full rounded-md border bg-background px-2"
            value={method}
            onChange={(e) => set({ ...filter, method: e.target.value })}
          >
            <option value="">All methods</option>
            {method && !methods.has(method) && <option value={method}>{method}</option>}
            {[...methods].map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Saved calculations only · Dates use your local time</span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            set(empty);
            group("Month");
            setError(false);
          }}
        >
          Clear filters
        </Button>
      </div>
      {invalid ? (
        <p role="alert">Choose an end date on or after the start date.</p>
      ) : query.isError ? (
        <div role="alert">
          Could not load analytics.{" "}
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : query.isPending ? (
        <p role="status">Loading calculations…</p>
      ) : !rows.length ? (
        <p role="status">No saved calculations match these filters.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {(["Runs", ...outcomes] as const).map((k) => (
              <div
                key={k}
                className="rounded-xl bg-muted/50 p-4"
                style={{ color: k === "Runs" ? "#075a92" : colours[k] }}
              >
                <dt className="text-sm font-semibold">{k}</dt>
                <dd className="text-2xl font-bold tabular-nums">
                  {k === "Runs" ? rows.length : months.reduce((n, g) => n + g[k], 0)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            Each run counts once. Fail takes priority over Review, then Pass. Notes alone count as
            Unrated.
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0 rounded-xl border p-4">
              <h3 className="mb-4 font-semibold">Runs by active month</h3>
              <ResponsiveContainer width="100%" height={214}>
                <BarChart data={months}>
                  <CartesianGrid vertical={false} strokeDasharray="4 4" />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis allowDecimals={false} width={35} fontSize={11} />
                  <Tooltip cursor={{ fill: "#eef6fa" }} />
                  {outcomes.map((k) => (
                    <Bar
                      key={k}
                      dataKey={k}
                      stackId="runs"
                      fill={colours[k]}
                      maxBarSize={58}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="min-w-0 rounded-xl border p-4">
              <h3 className="mb-4 font-semibold">Saved results in run order</h3>
              {series?.data.length ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    {series.label} · {series.data.length} numeric results
                  </p>
                  <ResponsiveContainer width="100%" height={194}>
                    <LineChart data={series.data} margin={{ right: 15, top: 12, bottom: 10 }}>
                      <CartesianGrid vertical={false} strokeDasharray="4 4" />
                      <XAxis dataKey="label" hide />
                      <YAxis width={68} fontSize={11} domain={["auto", "auto"]} />
                      <Tooltip
                        allowEscapeViewBox={{ x: false, y: false }}
                        wrapperStyle={{
                          maxWidth: "100%",
                          whiteSpace: "normal",
                          overflowWrap: "anywhere",
                        }}
                      />
                      <Line
                        name={series.label}
                        type="linear"
                        dataKey="value"
                        stroke="#0964ab"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                        isAnimationActive={false}
                        connectNulls={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </>
              ) : (
                <p className="rounded-lg bg-muted/50 p-5 text-sm text-muted-foreground">
                  {method
                    ? "No numeric primary result for this selection."
                    : "Choose a method above to plot its saved results in a single unit."}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Compare by">
              {(["Month", "Sample", "Batch"] as const).map((k) => (
                <Button
                  key={k}
                  size="sm"
                  variant={by === k ? "default" : "outline"}
                  aria-pressed={by === k}
                  onClick={() => group(k)}
                >
                  {k}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void download(false)}>
                CSV by {by.toLowerCase()}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void download(true)}>
                Excel · all summaries
              </Button>
            </div>
          </div>
          {error && <p role="alert">Export failed. Try again.</p>}
          <div className="max-h-72 overflow-auto rounded-xl border">
            <table className="w-full text-right text-sm tabular-nums">
              <caption className="sr-only">Run counts by {by}</caption>
              <thead className="sticky top-0 bg-muted">
                <tr>
                  <th className="p-3 text-left">{by}</th>
                  {["Runs", ...outcomes].map((k) => (
                    <th className="p-3" key={k}>
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((g, i) => (
                  <tr className="border-t hover:bg-muted/40" key={i}>
                    <th className="max-w-64 break-all p-3 text-left font-medium">{g.label}</th>
                    <td className="p-3 font-semibold">{g.total}</td>
                    {outcomes.map((k) => (
                      <td className="p-3" key={k}>
                        {g[k]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-primary">
              Inspect matching runs ({rows.length})
            </summary>
            <ul className="mt-3 max-h-60 divide-y overflow-auto text-sm">
              {rows
                .slice()
                .reverse()
                .map((r) => (
                  <li key={r.id}>
                    <Link
                      className="flex flex-wrap justify-between gap-2 py-3 hover:underline"
                      to="/history"
                      search={{ run: r.id }}
                    >
                      <span className="break-all">
                        {r.sample_id} · {r.batch_number ?? "No batch"} · {r.method_title}
                      </span>
                      <span>
                        {new Date(r.created_at).toLocaleString()} · {outcome(r.verdicts)}
                      </span>
                    </Link>
                  </li>
                ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
