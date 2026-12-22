import { validateWorkflow } from "./workflow";
const destinations = [
  "reports",
  "team",
  "samples",
  "analytics",
  "approvals",
  "profile",
  "history",
] as const;
export function labDestination(value: unknown) {
  return destinations.find((page) => page === value);
}
export function activeSection(path: string, workflow: unknown) {
  const page = path.replace(/\/+$/, "");
  if (!page) return "/dashboard";
  if (page !== "/tools") return page;
  const tab = validateWorkflow(workflow);
  return tab === "upload" || tab === "trend" ? tab : page;
}
