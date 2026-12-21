import type { Sample } from "@/lib/samples";
import { useState, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { snapshot } from "@/lib/calculators/snapshot";
import { saveRun } from "@/lib/calculators/save.functions";

export function SaveRun({
  method,
  values,
  samples = [],
  revision,
}: {
  revision?: {
    parent: string;
    reason: string;
    sample: string;
    batch: string | null;
    changed: boolean;
    onSaved: (id: string) => void;
  };
  samples?: Sample[];
  method: string;
  values: Record<string, string>;
}) {
  const [sample, setSample] = useState("");
  const [batch, setBatch] = useState("");
  const client = useQueryClient();
  const request = useRef({ key: "", id: "" });
  const payload = {
    calculatorId: method,
    values,
    sampleId: revision ? revision.sample : sample.trim(),
    ...(revision ? { revision: { parent: revision.parent, reason: revision.reason.trim() } } : {}),
    batchNumber: revision ? revision.batch : batch.trim() || null,
  };
  const key = JSON.stringify(payload);
  const valid = !!snapshot(method, values);
  const save = useMutation({
    mutationFn: async () => {
      if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
      await saveRun({ data: { ...payload, id: request.current.id } });
      return key;
    },
    onSuccess: () => {
      if (revision) {
        void client.invalidateQueries({ queryKey: ["run-audit"] });
        revision.onSaved(request.current.id);
      }
      void client.invalidateQueries({ queryKey: ["calculation-runs"] });
    },
  });
  const saved = save.data === key;
  return (
    <div className="space-y-3 border-t pt-4">
      {samples.length > 0 && (
        <label className="block text-sm font-medium">
          Use a registered sample
          <select
            aria-label="Use a registered sample"
            disabled={save.isPending}
            className="mt-2 block h-10 w-full rounded-lg border bg-background px-3"
            value={
              samples.find((s) => s.sample_id === sample && (s.batch_number ?? "") === batch)?.id ??
              ""
            }
            onChange={(e) => {
              const entry = samples.find((s) => s.id === e.target.value);
              setSample(entry?.sample_id ?? "");
              setBatch(entry?.batch_number ?? "");
            }}
          >
            <option value="">Enter manually</option>
            {samples.map((s) => (
              <option key={s.id} value={s.id}>
                {s.sample_id} · {s.batch_number ?? "No batch"} · {s.material} · {s.status}
              </option>
            ))}
          </select>
        </label>
      )}
      {!revision && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={method + "-sample"}>Sample ID</Label>
            <Input
              id={method + "-sample"}
              value={sample}
              maxLength={100}
              required
              disabled={save.isPending}
              placeholder="e.g. QC-001"
              onChange={(e) => setSample(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={method + "-batch"}>Batch number (optional)</Label>
            <Input
              id={method + "-batch"}
              value={batch}
              maxLength={100}
              disabled={save.isPending}
              onChange={(e) => setBatch(e.target.value)}
            />
          </div>
        </div>
      )}
      <Button
        type="button"
        className="w-full"
        disabled={
          (revision && (!revision.changed || !revision.reason.trim())) ||
          !valid ||
          !payload.sampleId ||
          save.isPending ||
          saved
        }
        onClick={() => save.mutate()}
      >
        <Save />
        {save.isPending
          ? "Saving…"
          : saved
            ? "Saved"
            : revision
              ? "Save revision"
              : "Save calculation"}
      </Button>
      {save.isError && request.current.key === key ? (
        <p role="alert" className="text-sm text-destructive">
          {revision
            ? "Save unconfirmed. Refresh and check the latest version before retrying."
            : "Save couldn’t be confirmed. Check your connection and retry."}
        </p>
      ) : (
        <p role="status" className="text-xs text-muted-foreground">
          {saved
            ? "Calculation saved. View recent activity on your dashboard."
            : !valid
              ? "Complete the calculator with valid inputs to save."
              : !payload.sampleId
                ? "Enter a sample ID to save."
                : revision
                  ? "Change an input and provide a reason to save a revision."
                  : "Review the values before saving a new record."}
        </p>
      )}
    </div>
  );
}
