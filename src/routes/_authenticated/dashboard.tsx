import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, lazy, Suspense } from "react";
import {
  ClipboardList,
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

const Reviews = lazy(() => import("@/components/dashboard/Reviews"));
const Samples = lazy(() => import("@/components/dashboard/Samples"));
const Analytics = lazy(() => import("@/components/dashboard/Analytics"));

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
  const [showReviews, setShowReviews] = useState(false);
  const [showSamples, setShowSamples] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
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
    <div className="mx-auto max-w-6xl space-y-7 px-4 py-8 sm:px-6 sm:py-12">
      <header className="relative isolate overflow-hidden rounded-3xl bg-linear-to-br from-[#073560] via-[#075a92] to-[#087771] p-7 text-white sm:p-10">
        <div
          aria-hidden="true"
          className="absolute -right-10 -top-20 -z-10 size-80 rounded-full border border-white/15 ring-32 ring-white/5"
        />
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.18em] text-teal-100">
          Analyst dashboard
        </p>
        <h1 className="break-words font-display text-3xl font-bold tracking-tight sm:text-4xl">
          {profile.data ? "Welcome, " + profile.data : "Lab workspace"}
        </h1>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild className="bg-white text-[#075a92] hover:bg-blue-50">
            <Link to="/tools" search={{ workflow: "upload" }}>
              <Upload />
              Upload &amp; analyse
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="border-white/40 bg-transparent text-white hover:bg-white/15 hover:text-white"
          >
            <Link to="/tools" search={{ workflow: "trend" }}>
              <ChartNoAxesCombined />
              Review trends
            </Link>
          </Button>
          <Button
            variant="outline"
            className="border-white/40 bg-transparent text-white hover:bg-white/15 hover:text-white"
            aria-expanded={showAnalytics}
            onClick={() => {
              setShowSamples(false);
              setShowReviews(false);
              setShowAnalytics(!showAnalytics);
            }}
          >
            <ChartNoAxesCombined />
            {showAnalytics ? "Hide analytics" : "Calculation analytics"}
          </Button>
          <Button
            variant="outline"
            className="border-white/40 bg-transparent text-white hover:bg-white/15 hover:text-white"
            aria-expanded={showSamples}
            onClick={() => {
              setShowAnalytics(false);
              setShowReviews(false);
              setShowSamples(!showSamples);
            }}
          >
            <ClipboardList />
            {showSamples ? "Hide samples" : "Samples & batches"}
          </Button>
          <Button
            variant="outline"
            className="border-white/40 bg-transparent text-white hover:bg-white/15 hover:text-white"
            aria-expanded={showReviews}
            onClick={() => {
              setShowAnalytics(false);
              setShowSamples(false);
              setShowReviews(!showReviews);
            }}
          >
            <FileCheck2 />
            {showReviews ? "Hide reviews" : "Approvals"}
          </Button>
        </div>
      </header>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            ["Saved calculations", runs.data?.total, Calculator],
            ["Documents analysed", docs.data?.total, Files],
            ["Reviewed runs", docs.data?.reviewed, FileCheck2],
            ["Trend reviews", trends.data?.total, ChartNoAxesCombined],
          ] as const
        ).map(([title, value, Icon]) => (
          <div
            key={title}
            className="flex items-center justify-between rounded-2xl border bg-card p-5 shadow-sm"
          >
            <dt className="flex items-center gap-3 text-sm font-medium">
              <Icon aria-hidden="true" className="size-5 text-primary" />
              {title}
            </dt>
            <dd className="text-2xl font-semibold tabular-nums">{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {showReviews && (
        <Suspense fallback={<p>Loading reviews…</p>}>
          <Reviews user={id} />
        </Suspense>
      )}
      {showSamples && (
        <Suspense fallback={<p role="status">Loading samples…</p>}>
          <Samples user={id} />
        </Suspense>
      )}
      {showAnalytics && (
        <Suspense fallback={<p role="status">Loading analytics…</p>}>
          <Analytics user={id} />
        </Suspense>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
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
  );
}
