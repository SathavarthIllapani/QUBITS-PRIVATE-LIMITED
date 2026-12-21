import { validateWorkflow } from "@/lib/workflow";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Outlet } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      throw redirect({
        to: "/auth",
        search:
          location.pathname.replace(/\/+$/, "") === "/profile"
            ? { next: "profile" }
            : location.pathname.replace(/\/+$/, "") === "/dashboard"
              ? {}
              : {
                  workflow: validateWorkflow(
                    new URLSearchParams(location.searchStr).get("workflow"),
                  ),
                },
      });
    }
  },
  component: () => <Outlet />,
});
