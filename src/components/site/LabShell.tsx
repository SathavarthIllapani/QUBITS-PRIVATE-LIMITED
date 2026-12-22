import { NotificationBell } from "@/components/dashboard/Notifications";
import { Link, Outlet, useMatches } from "@tanstack/react-router";
import { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChartColumn,
  ChevronRight,
  CircleUserRound,
  ClipboardList,
  FileCheck2,
  FileText,
  Files,
  FlaskConical,
  History,
  LayoutDashboard,
  Menu,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { useAuthSession } from "@/hooks/use-auth-session";
import { activeSection } from "@/lib/lab-destination";
import logo from "@/assets/qubits-logo.png.asset.json";

const groups = [
  {
    label: "Workspace",
    items: [
      ["/dashboard", "Overview", LayoutDashboard],
      ["/samples", "Samples & batches", ClipboardList],
      ["/tools", "Calculators", FlaskConical],
      ["upload", "Upload & analyse", Files],
      ["/history", "Calculation history", History],
    ],
  },
  {
    label: "Review",
    items: [
      ["/approvals", "Approvals", FileCheck2],
      ["/team", "Team management", Users],
      ["/analytics", "Analytics", ChartColumn],
      ["/reports", "Reports", FileText],
      ["trend", "Trend review", TrendingUp],
    ],
  },
  {
    label: "Resources",
    items: [
      ["/formulas", "Formula library", BookOpen],
      ["/profile", "My profile", CircleUserRound],
    ],
  },
] as const;
function Navigation({ active, close }: { active: string; close: () => void }) {
  return (
    <div className="flex h-full flex-col overflow-y-auto bg-[#09213c] px-4 pb-5 text-slate-200">
      <Link
        to="/dashboard"
        onClick={close}
        className="flex items-center gap-3 border-b border-white/10 py-5 pl-2"
      >
        <img alt="" src={logo.url} className="size-10 rounded-xl bg-white object-contain" />
        <span>
          <strong className="block font-display text-lg tracking-wide text-white">QUBITS</strong>
          <span className="block text-[10px] uppercase tracking-[.17em] text-slate-300">
            Private Limited
          </span>
        </span>
      </Link>
      <nav aria-label="Lab workspace" className="flex-1">
        {groups.map((group) => (
          <div key={group.label} className="mt-6 space-y-1">
            <h2 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">
              {group.label}
            </h2>
            {group.items.map(([key, label, Icon]) => {
              const selected = key === active;
              const content = (
                <>
                  <Icon size={18} aria-hidden className={selected ? "text-teal-200" : ""} />
                  {label}
                  {key === "/formulas" && <ArrowUpRight className="ml-auto" size={14} />}
                </>
              );
              const props = {
                onClick: close,
                className:
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors " +
                  (selected
                    ? "bg-[#174671] text-white ring-1 ring-inset ring-white/10"
                    : "hover:bg-white/10 hover:text-white"),
                activeOptions: { exact: true, includeSearch: !selected },
                "aria-current": selected ? ("page" as const) : undefined,
              };
              return key === "upload" || key === "trend" || key === "/tools" ? (
                <Link
                  key={key}
                  {...props}
                  to="/tools"
                  search={{ workflow: key === "/tools" ? "assay-potency" : key }}
                >
                  {content}
                </Link>
              ) : (
                <Link key={key} {...props} to={key}>
                  {content}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <Link
        className="mt-8 flex items-center justify-between border-t border-white/10 px-3 pt-5 text-sm text-slate-300 hover:text-white"
        to="/"
        onClick={close}
      >
        Company website <ArrowUpRight size={16} />
      </Link>
    </div>
  );
}
export function LabShell() {
  const page = useMatches({ select: (matches) => matches.at(-1) });
  const { user, loading } = useAuthSession();
  const [open, setOpen] = useState(false);
  const active = activeSection(
    page?.pathname ?? "/",
    (page?.search as Record<string, unknown> | undefined)?.["workflow"],
  );
  const title = groups
    .flatMap((g) => g.items.map(([key, label]) => ({ key, label })))
    .find((i) => i.key === active)?.label;
  const close = () => setOpen(false);
  if (!user)
    return (
      <p className="p-8" role="status">
        {loading ? "Opening workspace…" : <Link to="/auth">Sign in to continue</Link>}
      </p>
    );
  return (
    <div
      key={user.id}
      className="min-h-dvh bg-[#f4f7fb] lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]"
    >
      <aside className="sticky top-0 hidden h-dvh lg:block print:hidden">
        <Navigation active={active} close={close} />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-white/95 px-4 backdrop-blur sm:px-7 print:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger aria-label="Open navigation" className="rounded-lg border p-2 lg:hidden">
              <Menu size={18} />
            </SheetTrigger>
            <SheetContent
              side="left"
              className="w-72 max-w-[92vw] border-0 bg-[#09213c] p-0 text-white"
            >
              <SheetTitle className="sr-only">Lab navigation</SheetTitle>
              <SheetDescription className="sr-only">Choose a workspace page</SheetDescription>
              <Navigation active={active} close={close} />
            </SheetContent>
          </Sheet>
          <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex">
            <Activity size={17} className="text-teal-700" />
            Lab workspace <ChevronRight size={14} />
          </span>
          <span className="truncate text-sm font-semibold">{title}</span>
          <div className="ml-auto shrink-0">
            <NotificationBell user={user.id} />
          </div>
          <Link
            to="/profile"
            className="flex min-w-0 shrink-0 items-center gap-3"
            aria-label="My account"
          >
            <span className="hidden max-w-52 truncate text-sm text-muted-foreground md:block">
              {user.email}
            </span>
            <span className="grid size-9 place-items-center rounded-full bg-blue-100 font-semibold text-blue-800">
              {user.email?.slice(0, 1).toUpperCase() || "Q"}
            </span>
          </Link>
        </header>
        <div role={active === "/history" ? undefined : "main"}>
          <Outlet />
        </div>
      </div>
    </div>
  );
}
