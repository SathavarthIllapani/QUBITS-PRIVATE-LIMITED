import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runRequest, snapshot } from "./snapshot";

export const saveRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => runRequest.parse(input))
  .handler(async ({ context, data }) => {
    const record = snapshot(data.calculatorId, data.values);
    if (!record) throw new Error("Check the calculator inputs.");
    const { data: profile, error } = await context.supabase
      .from("profiles")
      .select("display_name")
      .eq("id", context.userId)
      .single();
    if (error || !profile) throw new Error("Analyst profile unavailable.");
    // Only this server handler writes snapshots. Never accept the owner or results from the client.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: failure } = await supabaseAdmin.from("calculation_runs").insert({
      ...record,
      previous_run: data.revision?.parent ?? null,
      revision_reason: data.revision?.reason ?? null,
      id: data.id,
      user_id: context.userId,
      analyst_name: profile.display_name.trim() || "Analyst",
      sample_id: data.sampleId,
      batch_number: data.batchNumber,
    });
    if (failure) {
      if (failure.code === "23505") {
        // A retry after a lost response may already have a committed row.
        const { data: prior } = await context.supabase
          .from("calculation_runs")
          .select("sample_id,batch_number,calculator_id,inputs,previous_run,revision_reason")
          .eq("id", data.id)
          .eq("user_id", context.userId)
          .maybeSingle();
        const inputs = prior?.inputs;
        if (
          prior &&
          prior.previous_run === (data.revision?.parent ?? null) &&
          prior.revision_reason === (data.revision?.reason ?? null) &&
          prior.sample_id === data.sampleId &&
          prior.batch_number === data.batchNumber &&
          prior.calculator_id === data.calculatorId &&
          inputs &&
          typeof inputs === "object" &&
          !Array.isArray(inputs) &&
          Object.entries(data.values).every(([k, v]) => inputs[k] === v)
        )
          return { id: data.id };
      }
      throw new Error("Could not save calculation.");
    }
    return { id: data.id };
  });
