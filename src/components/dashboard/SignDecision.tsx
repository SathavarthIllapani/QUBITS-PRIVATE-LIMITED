import { useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
export function Receipt({
  id,
  name,
  receipt,
  time,
}: {
  id: string;
  name: string | null | undefined;
  receipt: string | null | undefined;
  time: string | null | undefined;
}) {
  const [message, show] = useState("");
  if (!receipt)
    return (
      <p className="text-sm text-muted-foreground">
        No electronic signature recorded {time && " · " + new Date(time).toISOString()}
      </p>
    );
  return (
    <div className="space-y-2 rounded-lg border p-3 text-sm break-words">
      <strong>Electronic signature · {name}</strong>
      <p>
        {time && new Date(time).toISOString()} · Receipt {receipt}
      </p>
      <Button
        variant="outline"
        disabled={message === "Checking…"}
        onClick={async () => {
          show("Checking…");
          try {
            const { data, error } = await supabase.rpc("review_signature", {
              target: id,
              decision: "verify",
            });
            if (error) throw error;
            show(
              data === "matched"
                ? "Saved review and calculation match the signing record."
                : data === "mismatch"
                  ? "Mismatch. Do not rely on this decision."
                  : "Signature unavailable.",
            );
          } catch {
            show("Verification unavailable. Try again.");
          }
        }}
      >
        Verify signature
      </Button>
      <p role="status">{message}</p>
    </div>
  );
}
