import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { z } from "zod";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";

const titles = {
  submitted: "Review requested",
  "under review": "Review in progress",
  approved: "Calculation approved",
  rejected: "Calculation rejected",
  expired: "Sample expired",
  today: "Sample expires today",
  soon: "Sample expires soon",
};
const schema = z.array(
  z.object({
    key: z.string(),
    id: z.string(),
    kind: z.enum(["submitted", "under review", "approved", "rejected", "expired", "today", "soon"]),
    label: z.string(),
    expiry: z.string().nullable(),
    read: z.boolean(),
  }),
);
type Notice = z.infer<typeof schema>[number];
function useInbox(user: string) {
  return useQuery({
    queryKey: ["lab-inbox", user],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("lab_inbox");
      if (error) throw error;
      return schema.parse(data);
    },
    gcTime: 0,
    retry: 1,
    refetchInterval: 60000,
  });
}
function Entry({ item, onOpen }: { item: Notice; onOpen?: () => void }) {
  const target = item.expiry ? "/samples" : "/approvals";
  return (
    <Link
      to={target}
      search={{ focus: item.id }}
      onClick={onOpen}
      className="block min-w-0 flex-1 break-words text-sm hover:underline"
    >
      <span className="block font-semibold text-primary">{titles[item.kind]}</span>
      {item.label}
      {!item.expiry && (
        <small className="block text-muted-foreground">Report {item.id.slice(0, 8)}</small>
      )}
      {item.expiry && <time className="block text-xs text-muted-foreground">{item.expiry}</time>}
    </Link>
  );
}
function Status({ query }: { query: ReturnType<typeof useInbox> }) {
  return query.isError ? (
    <button onClick={() => void query.refetch()}>Unable to load. Retry</button>
  ) : (
    <p>Loading…</p>
  );
}
export function NotificationBell({ user }: { user: string }) {
  const client = useQueryClient();
  const query = useInbox(user);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const channels = ["run_reviews", "lab_members", "lab_samples", "lab_notice_reads"].map(
      (table) =>
        supabase
          .channel("inbox-" + user + table)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table,
              ...(table === "run_reviews" ? {} : { filter: "user_id=eq." + user }),
            },
            () => {
              void client.invalidateQueries({ queryKey: ["lab-inbox", user] });
            },
          )
          .subscribe(),
    );
    return () => channels.forEach((ch) => void supabase.removeChannel(ch));
  }, [user, client]);
  const mark = useMutation({
    mutationFn: async (keys: string[]) => {
      const { error } = await supabase.rpc("read_lab_notices", { notice_keys: keys });
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["lab-inbox", user] }),
  });
  const items = query.isError ? undefined : query.data;
  const unread = items?.filter((n) => !n.read).map((n) => n.key) ?? [];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          aria-label={items ? "Notifications, " + unread.length + " unread" : "Notifications"}
          className="relative rounded-full p-2 hover:bg-muted"
        >
          <Bell size={20} />
          {unread.length > 0 && (
            <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
              {unread.length > 99 ? "99+" : unread.length}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        className="w-[min(24rem,calc(100vw-1.5rem))]"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Notifications</h2>
          {unread.length > 0 && (
            <button
              className="text-sm text-primary"
              disabled={mark.isPending}
              onClick={() => mark.mutate(unread)}
            >
              Mark all as read
            </button>
          )}
        </div>
        {mark.isError && <p role="alert">Could not mark as read. Try again.</p>}
        <div className="mt-3 max-h-[55vh] divide-y overflow-y-auto">
          {!items ? (
            <Status query={query} />
          ) : !items.length ? (
            <p>No notifications yet.</p>
          ) : (
            items.map((item) => (
              <div key={item.key} className="flex items-center gap-2 py-3">
                <Entry
                  item={item}
                  onOpen={() => {
                    setOpen(false);
                    if (!item.read) mark.mutate([item.key]);
                  }}
                />
                {!item.read && (
                  <button
                    disabled={mark.isPending}
                    onClick={() => mark.mutate([item.key])}
                    className="rounded-full bg-blue-50 px-2 py-2 text-xs text-blue-800"
                  >
                    Mark as read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
export function PendingTasks({ user }: { user: string }) {
  const query = useInbox(user);
  const [all, setAll] = useState(false);
  const tasks = query.data?.filter((item) => item.kind !== "approved" && item.kind !== "rejected");
  return (
    <section className="rounded-2xl border bg-card p-6">
      <h2 className="mb-3 font-display text-xl font-semibold">Pending tasks</h2>
      {query.isError || !tasks ? (
        <Status query={query} />
      ) : !tasks.length ? (
        <p className="text-sm text-muted-foreground">
          No pending reviews or sample expiry reminders.
        </p>
      ) : (
        <>
          <div className="divide-y">
            {tasks.slice(0, all ? tasks.length : 3).map((item) => (
              <div key={item.key} className="py-2">
                <Entry item={item} />
              </div>
            ))}
          </div>
          {tasks.length > 3 && (
            <button className="text-sm text-primary" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : "View all (" + tasks.length + ")"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
