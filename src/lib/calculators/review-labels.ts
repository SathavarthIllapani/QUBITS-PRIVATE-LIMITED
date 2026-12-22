import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
const schema = z.object({
  names: z.record(z.string(), z.string()),
  versions: z.record(z.string(), z.number()),
  superseded: z.array(z.string()),
});
export type Labels = z.infer<typeof schema>;
export function useLabels(user: string) {
  return useQuery({
    queryKey: ["review-labels", user],
    gcTime: 0,
    retry: 1,
    refetchInterval: 30000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("review_labels");
      if (error) throw error;
      return schema.parse(data);
    },
  });
}
export function reviewerName(id: string, labels?: Labels) {
  const short = id.slice(0, 8);
  const name = labels?.names[id];
  return name ? name + " · " + short : "Account " + short;
}
export function version(id: string, labels?: Labels) {
  const n = labels?.versions[id];
  return n ? "V" + n : "#" + id.slice(0, 8);
}
export function badge(state: string) {
  const color =
    state === "approved"
      ? "bg-emerald-100 text-emerald-900"
      : state === "rejected"
        ? "bg-rose-100 text-rose-900"
        : state === "submitted" || state === "under review"
          ? "bg-amber-100 text-amber-900"
          : "bg-slate-100 text-slate-800";
  return "inline-block rounded-full px-3 py-1 text-xs font-semibold capitalize " + color;
}
export function weightWarning(method: string, outputs: unknown) {
  if (method !== "solution-weighing" || !outputs || typeof outputs !== "object") return null;
  const data = outputs as Record<string, unknown>;
  return Number(data["weightMg"]) >= 1000000 || Number(data["weightG"]) >= 1000
    ? "Large calculated weight (1 kg or more). Check the units and potency percentage against the source record. This reminder does not affect the verdict."
    : null;
}
