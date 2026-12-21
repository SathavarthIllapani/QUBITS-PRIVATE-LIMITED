import { labDestination } from "@/lib/lab-destination";
import { validateWorkflow } from "@/lib/workflow";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { LabShell } from "@/components/site/LabShell";

import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      const path = location.pathname.replace(/\/+$/, "");
      const next = labDestination(path.slice(1));
      throw redirect({
        to: "/auth",
        search: next
          ? { next }
          : path === "/dashboard"
            ? {}
            : {
                workflow: validateWorkflow(new URLSearchParams(location.searchStr).get("workflow")),
              },
      });
    }
  },
  component: LabShell,
});
