import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  BriefcaseBusiness,
  Mail,
  Pencil,
  LogOut,
  FlaskConical,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthSession } from "@/hooks/use-auth-session";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [{ title: "My profile | Qubits Lab Calculator" }, { name: "robots", content: "noindex" }],
  }),
  component: ProfilePage,
});

type Details = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "display_name" | "organization" | "job_title"
>;
const fields = [
  ["display_name", "Display name", "Your full name", "name"],
  ["job_title", "Job title", "e.g. QC analyst", "organization-title"],
  ["organization", "Organization", "Laboratory or company", "organization"],
] as const;
const columns = "display_name,job_title,organization";
function ProfilePage() {
  const { user, loading } = useAuthSession();
  if (!user)
    return (
      <div className="p-10 text-center">
        {loading ? (
          "Loading profile…"
        ) : (
          <Link to="/auth" search={{ next: "profile" }}>
            Sign in to view your profile
          </Link>
        )}
      </div>
    );
  return (
    <Profile
      key={user.id}
      id={user.id}
      email={user.email ?? ""}
      confirmed={Boolean(user.email_confirmed_at)}
    />
  );
}

function Profile({ id, email, confirmed }: { id: string; email: string; confirmed: boolean }) {
  const client = useQueryClient();
  const key = ["profile", id];
  const [draft, setDraft] = useState<Details | null>(null);
  const profile = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select(columns).eq("id", id).single();
      if (error) throw error;
      return data;
    },
    retry: 1,
  });
  useEffect(() => {
    const refresh = () => void client.invalidateQueries({ queryKey: ["profile", id] });
    const channel = supabase
      .channel("profile:" + id)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: "id=eq." + id },
        refresh,
      )
      .subscribe();
    // Refresh other tabs even on installations without profile replication.
    const tabs =
      typeof BroadcastChannel === "function" ? new BroadcastChannel("profile:" + id) : null;
    if (tabs) tabs.onmessage = refresh;
    return () => {
      tabs?.close();
      void supabase.removeChannel(channel);
    };
  }, [client, id]);
  const save = useMutation({
    mutationFn: async (values: Details) => {
      const { data, error } = await supabase
        .from("profiles")
        .update({
          display_name: values.display_name.trim(),
          job_title: values.job_title?.trim() || null,
          organization: values.organization?.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select(columns)
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      client.setQueryData(key, data);
      setDraft(null);
      void client.invalidateQueries({ queryKey: key });
      if (typeof BroadcastChannel === "function") {
        const tabs = new BroadcastChannel("profile:" + id);
        tabs.postMessage("refresh");
        tabs.close();
      }
    },
  });
  const logout = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      client.clear();
      window.location.replace("/");
    },
  });
  const details = profile.data;
  if (!details)
    return (
      <div className="p-12 text-center">
        {profile.isError ? (
          <p role="alert">
            Couldn’t load your profile.{" "}
            <Button variant="outline" onClick={() => void profile.refetch()}>
              Retry
            </Button>
          </p>
        ) : (
          "Loading profile…"
        )}
      </div>
    );
  const name = details.display_name.trim() || email.split("@")[0] || "Analyst";
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-16">
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold tracking-tight">My profile</h1>
        <Button
          variant="ghost"
          disabled={logout.isPending || save.isPending}
          onClick={() => logout.mutate()}
        >
          <LogOut />
          Sign out
        </Button>
      </div>
      {logout.isError && <p role="alert">Sign out failed. Please try again.</p>}
      <div className="overflow-hidden rounded-3xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center gap-5 bg-linear-to-br from-[#073560] via-[#075a92] to-[#087771] p-6 text-white sm:p-9">
          <div
            aria-hidden="true"
            className="grid size-20 place-items-center rounded-full bg-white text-2xl font-bold text-[#075a92] ring-4 ring-white/20"
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1 basis-48">
            <h2 className="break-words font-display text-2xl font-semibold">{name}</h2>
            <p className="mt-1 flex items-center gap-2 text-sm text-white/90">
              <Mail className="size-4 shrink-0" />
              <span className="break-all">{email}</span>
            </p>
          </div>
          {confirmed && (
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium">
              <BadgeCheck className="size-4" />
              Email verified
            </span>
          )}
        </div>
        <div className="p-6 sm:p-9">
          {draft ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (draft.display_name.trim() && !save.isPending) save.mutate(draft);
              }}
            >
              <h2 className="mb-5 text-xl font-semibold">Edit profile</h2>
              <fieldset disabled={save.isPending} className="grid gap-5 sm:grid-cols-2">
                {fields.map(([field, label, placeholder, autoComplete]) => (
                  <div key={field} className={field === "display_name" ? "sm:col-span-2" : ""}>
                    <Label htmlFor={field}>{label}</Label>
                    <Input
                      className="mt-2"
                      id={field}
                      autoComplete={autoComplete}
                      placeholder={placeholder}
                      required={field === "display_name"}
                      maxLength={120}
                      value={draft[field] ?? ""}
                      onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                    />
                  </div>
                ))}
              </fieldset>
              {save.isError && (
                <p role="alert" className="mt-4 text-destructive">
                  Couldn’t save changes. Your edits are still here. Please retry.
                </p>
              )}
              <div className="mt-6 flex justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => {
                    setDraft(null);
                    save.reset();
                  }}
                >
                  Cancel
                </Button>
                <Button disabled={!draft.display_name.trim() || save.isPending}>
                  {save.isPending ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Professional details</h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    save.reset();
                    setDraft({ ...details });
                  }}
                >
                  <Pencil />
                  Edit profile
                </Button>
              </div>
              <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                {(
                  [
                    ["Job title", details.job_title, BriefcaseBusiness],
                    ["Organization", details.organization, Building2],
                  ] as const
                ).map(([label, value, Icon]) => (
                  <div key={label} className="min-w-0 rounded-xl border bg-secondary/40 p-5">
                    <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Icon className="size-4 text-primary" />
                      {label}
                    </dt>
                    <dd className="mt-2 break-words font-medium">{value || "Not added yet"}</dd>
                  </div>
                ))}
              </dl>
              {save.isSuccess && (
                <p className="mt-4 text-sm text-brand-green-deep" role="status">
                  Profile saved.
                </p>
              )}
              <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
                <span className="inline-flex items-center gap-2 font-medium">
                  <FlaskConical className="size-5 text-primary" />
                  Lab workspace
                </span>
                <Button asChild>
                  <Link to="/tools" search={{ workflow: "assay-potency" }}>
                    Open calculator
                    <ArrowRight />
                  </Link>
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
