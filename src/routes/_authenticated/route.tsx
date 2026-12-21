import { validateWorkflow } from "@/lib/workflow";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Outlet } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      const path = location.pathname.replace(/\/+$/, "");
      throw redirect({
        to: "/auth",
        search:
          path === "/history"
            ? { next: "history" }
            : path === "/profile"
              ? { next: "profile" }
              : path === "/dashboard"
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
