import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
export type Sample = Database["public"]["Tables"]["lab_samples"]["Row"];
export const statuses = ["Registered", "In progress", "On hold", "Completed"];
export const blank = {
  sample_id: "",
  batch_number: "",
  material: "",
  manufactured_on: "",
  expires_on: "",
  status: "Registered",
};
export function validate(d: typeof blank) {
  if (!d.sample_id.trim() || !d.material.trim())
    return "Enter a sample ID and product or material.";
  if (d.manufactured_on && d.expires_on && d.expires_on < d.manufactured_on)
    return "Expiry cannot be before manufacture.";
  if (!statuses.includes(d.status)) return "Select a valid status.";
  return "";
}
export async function saveSample(user: string, d: typeof blank, id?: string) {
  const problem = validate(d);
  if (problem) throw new Error(problem);
  const fields = {
    material: d.material.trim(),
    manufactured_on: d.manufactured_on || null,
    expires_on: d.expires_on || null,
    status: d.status,
  };
  const table = supabase.from("lab_samples");
  const request = id
    ? table.update(fields).eq("id", id).eq("user_id", user)
    : table.insert({
        ...fields,
        sample_id: d.sample_id.trim(),
        batch_number: d.batch_number.trim() || null,
      });
  const { data, error } = await request.select("*").single();
  if (error)
    throw new Error(
      error.code === "23505"
        ? "This sample and batch are already registered."
        : "Could not save the sample. Check your connection and retry.",
    );
  return data;
}
export function useSamples(user: string) {
  const client = useQueryClient();
  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel("samples:" + user)
      .on(
        "postgres_changes",
        { schema: "public", table: "lab_samples", event: "*", filter: "user_id=eq." + user },
        () => void client.invalidateQueries({ queryKey: ["samples", user] }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [client, user]);
  return useQuery({
    queryKey: ["samples", user],
    enabled: !!user,
    retry: 1,
    queryFn: async () => {
      const rows: Sample[] = [];
      for (;;) {
        const { data, count, error } = await supabase
          .from("lab_samples")
          .select("*", { count: "exact" })
          .eq("user_id", user)
          .order("created_at")
          .order("id")
          .range(rows.length, rows.length + 499);
        if (error || count === null || (!data.length && rows.length < count))
          throw new Error("Samples unavailable");
        rows.push(...data);
        if (rows.length >= count) return rows.reverse();
      }
    },
  });
}
export function filterSamples(rows: Sample[], search: string, status: string) {
  const term = search.trim().toLowerCase();
  return rows.filter(
    (s) =>
      (!status || s.status === status) &&
      [s.sample_id, s.batch_number, s.material].some((v) => v?.toLowerCase().includes(term)),
  );
}
export async function sampleRuns(s: Sample, page: number) {
  let q = supabase
    .from("calculation_runs")
    .select("id,created_at,method_title", { count: "exact" })
    .eq("user_id", s.user_id)
    .eq("sample_id", s.sample_id);
  q = s.batch_number === null ? q.is("batch_number", null) : q.eq("batch_number", s.batch_number);
  const { data, count, error } = await q
    .order("created_at", { ascending: false })
    .order("id")
    .range(page * 10, page * 10 + 9);
  if (error || count === null) throw new Error("History unavailable");
  return { data, count };
}
