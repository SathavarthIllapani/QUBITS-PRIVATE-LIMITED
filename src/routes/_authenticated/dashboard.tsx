import { PendingTasks } from "@/components/dashboard/Notifications";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  FileCheck2,
  Files,
  Calculator,
  FlaskConical,
  Search,
  Upload,
  Scale,
} from "lucide-react";
import { useAuthSession } from "@/hooks/use-auth-session";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORY_META } from "@/lib/calculators/registry";
import {
  getCalculations,
  findMethods,
  recentActivity,
  getDocuments,
  getTrends,
} from "@/lib/dashboard";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [{ title: "Dashboard | Qubits Lab Calculator" }, { name: "robots", content: "noindex" }],
  }),
  component: Dashboard,
});
function Dashboard() {
  const { user, loading } = useAuthSession();
  if (!user)
    return (
      <div className="p-10 text-center">
        {loading ? "Loading dashboard…" : <Link to="/auth">Sign in to view your dashboard</Link>}
      </div>
    );
  return <Workspace key={user.id} id={user.id} />;
}

function Workspace({ id }: { id: string }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const methods = findMethods(search);
  const profile = useQuery({
    queryKey: ["profile", id, "welcome"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data.display_name.trim();
    },
  });
  const runs = useQuery({
    queryKey: ["calculation-runs", id],
    queryFn: () => getCalculations(id),
    retry: 1,
  });
  const docs = useQuery({
    queryKey: ["analyses", "dashboard", id],
    queryFn: () => getDocuments(id),
    retry: 1,
  });
  const trends = useQuery({
    queryKey: ["trend-reviews", "dashboard", id],
    queryFn: () => getTrends(id),
    retry: 1,
  });
  useEffect(() => {
    const channel = supabase.channel("dashboard:" + id);
    for (const [table, key] of [
      ["analyses", "analyses"],
      ["trend_reviews", "trend-reviews"],
      ["profiles", "profile"],
      ["calculation_runs", "calculation-runs"],
    ] as const) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          filter: (table === "profiles" ? "id" : "user_id") + "=eq." + id,
        },
        () => void client.invalidateQueries({ queryKey: [key] }),
      );
    }
    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, client]);
  const activity = recentActivity(
    docs.data?.items ?? [],
    trends.data?.items ?? [],
    runs.data?.items ?? [],
  );
  const failed = docs.isError || trends.isError || runs.isError;
  const pending = docs.isPending || trends.isPending || runs.isPending;
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-7">
      <header className="relative isolate overflow-hidden rounded-2xl bg-linear-to-r from-[#0c345e] via-[#10558a] to-[#086c74] p-6 text-white sm:p-8">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden h-full w-2/5 sm:block"
          viewBox="0 0 400 180"
          preserveAspectRatio="none"
        >
          <defs>
            <pattern id="traceGrid" width="25" height="22" patternUnits="userSpaceOnUse">
              <path d="M25 0H0V22" fill="none" stroke="#fff" opacity=".14" />
            </pattern>
            <linearGradient id="traceFill" x2="0" y2="1">
              <stop stopColor="#73f9da" stopOpacity=".45" />
              <stop offset="1" stopColor="#73f9da" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="400" height="180" fill="url(#traceGrid)" />
          <path
            d="M0 142 Q45 139 65 141 C85 141 82 97 92 97 S98 141 124 141 H160 C184 141 179 28 194 28 S204 141 236 141 Q252 140 264 141 C280 141 277 75 289 75 S296 141 320 141 C337 141 336 113 343 113 S348 141 380 141 H400V190H0"
            fill="url(#traceFill)"
            stroke="#8bf7df"
            strokeWidth="2"
            opacity=".8"
          />
        </svg>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.18em] text-teal-100">
          Analyst overview
        </p>
        <h1 className="break-words font-display text-3xl font-bold tracking-tight sm:max-w-[60%]">
          {profile.data ? "Welcome, " + profile.data : "Lab workspace"}
        </h1>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild className="bg-white text-[#075a92] hover:bg-blue-50">
            <Link to="/tools" search={{ workflow: "assay-potency" }}>
              <FlaskConical />
              New calculation
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="border-white/40 bg-transparent text-white hover:bg-white/15 hover:text-white"
          >
            <Link to="/tools" search={{ workflow: "upload" }}>
              <Upload />
              Upload &amp; analyse
            </Link>
          </Button>
        </div>
      </header>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(
          [
            ["Saved calculations", runs.data?.total, Calculator],
            ["Documents analysed", docs.data?.total, Files],
            ["Reviewed runs", docs.data?.reviewed, FileCheck2],
            ["Trend reviews", trends.data?.total, ChartNoAxesCombined],
          ] as const
        ).map(([title, value, Icon]) => (
          <div key={title} className="space-y-3 rounded-xl border bg-card p-4 shadow-xs">
            <dt className="flex items-center gap-3 text-sm font-medium">
              <Icon aria-hidden="true" className="size-5 text-primary" />
              {title}
            </dt>
            <dd className="text-3xl font-semibold tabular-nums">{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-6 xl:grid-cols-[1.3fr_1fr]">
        <section className="rounded-2xl border bg-card p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold">Calculators</h2>
          <div className="relative mt-4">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Search calculators"
              className="pl-9"
              placeholder="Search by name or method"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {(["assay-potency", "dilution-preparation"] as const).map((category) => {
            const list = methods.filter((c) => c.category === category);
            const Icon = category === "assay-potency" ? FlaskConical : Scale;
            return list.length ? (
              <div key={category}>
                <h3 className="mt-6 mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
                  <Icon className="size-4" />
                  {CATEGORY_META[category].label}
                </h3>
                {list.map((c) => (
                  <Link
                    key={c.id}
                    to="/tools"
                    search={{ workflow: c.category, method: c.id }}
                    className="flex items-center justify-between gap-3 border-b py-3 text-sm font-medium last:border-0 hover:text-primary"
                  >
                    {c.title}
                    <ArrowUpRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                  </Link>
                ))}
              </div>
            ) : null;
          })}
          {!methods.length && (
            <p role="status" className="mt-5 text-sm">
              No matching calculators.{" "}
              <Button variant="link" onClick={() => setSearch("")}>
                Clear search
              </Button>
            </p>
          )}
        </section>
        <div className="min-w-0 space-y-5">
          <PendingTasks user={id} />
          <section className="min-w-0 rounded-2xl border bg-card p-6">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <h2 className="font-display text-xl font-semibold">Recent activity</h2>
              <Link to="/history" className="text-sm font-semibold text-primary hover:underline">
                Calculation history →
              </Link>
            </div>
            {failed && (
              <p role="alert" className="mt-4 text-sm">
                Some activity couldn’t be refreshed.{" "}
                <Button
                  variant="link"
                  onClick={() => {
                    void docs.refetch();
                    void trends.refetch();
                    void runs.refetch();
                  }}
                >
                  Retry
                </Button>
              </p>
            )}
            {pending ? (
              <p role="status" className="mt-5">
                Loading activity…
              </p>
            ) : activity.length ? (
              <ul className="mt-3 divide-y">
                {activity.map((item) => (
                  <li key={item.id} className="py-4">
                    <p className="break-all text-sm font-medium">
                      {item.workflow === "calculation" ? (
                        <Link
                          className="text-primary hover:underline"
                          to="/history"
                          search={{ run: item.id.slice(4) }}
                        >
                          {item.title}
                        </Link>
                      ) : (
                        item.title
                      )}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.kind} ·{" "}
                      <time dateTime={item.date}>
                        {new Date(item.date).toLocaleString(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </time>
                    </p>
                  </li>
                ))}
              </ul>
            ) : !failed ? (
              <div className="py-8 text-center">
                <Files className="mx-auto mb-3 size-7 text-primary" />
                <p className="font-medium">No saved activity yet</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Save a calculation or upload a document to start your history.
                </p>
              </div>
            ) : null}
            <Link
              className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
              to="/tools"
              search={{ workflow: "upload" }}
            >
              Open document history <ArrowUpRight className="size-4" />
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
