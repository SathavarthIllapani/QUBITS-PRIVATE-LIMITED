import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, ShieldAlert } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { describeRevision } from "@/lib/analysis/revisions";
import type { AnalysisDTO } from "@/lib/analysis/types";

interface RunHistoryDialogProps {
  entry: AnalysisDTO | null;
  onClose: () => void;
}

export function RunHistoryDialog({ entry, onClose }: RunHistoryDialogProps) {
  const analysisId = entry?.id ?? "";

  const query = useQuery({
    queryKey: ["analysis-revisions", analysisId],
    enabled: entry !== null,
    queryFn: async () => {
      const [revisions, check] = await Promise.all([
        supabase
          .from("analysis_revisions")
          .select("id, revision, action, changed_at, changed_fields")
          .eq("analysis_id", analysisId)
          .order("revision", { ascending: false }),
        supabase.rpc("verify_analysis_history", { p_analysis_id: analysisId }),
      ]);
      if (revisions.error) throw revisions.error;
      if (check.error) throw check.error;
      return { revisions: revisions.data ?? [], integrity: check.data?.[0] ?? null };
    },
  });

  const integrity = query.data?.integrity ?? null;

  return (
    <Dialog
      open={entry !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Change history</DialogTitle>
          <DialogDescription className="truncate">{entry?.fileName}</DialogDescription>
        </DialogHeader>

        {query.isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : query.isError ? (
          <p className="rounded-lg border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
            Change history is not available right now.
          </p>
        ) : (
          <div className="space-y-4">
            {integrity ? (
              integrity.intact ? (
                <p className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  Checksums match: {integrity.revisions} recorded{" "}
                  {integrity.revisions === 1 ? "entry" : "entries"}, none altered.
                </p>
              ) : (
                <p className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  This history does not match its checksums
                  {integrity.first_bad_revision
                    ? ` (from entry ${integrity.first_bad_revision})`
                    : ""}
                  . Contact your administrator.
                </p>
              )
            ) : null}

            {(query.data?.revisions.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">No history recorded for this run yet.</p>
            ) : (
              <ol className="max-h-80 space-y-3 overflow-y-auto pr-1">
                {query.data?.revisions.map((rev) => (
                  <li key={rev.id} className="border-l-2 border-primary/30 pl-3">
                    <p className="text-sm font-medium text-foreground">
                      {describeRevision(rev.action, rev.changed_fields)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      #{rev.revision} · {new Date(rev.changed_at).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
