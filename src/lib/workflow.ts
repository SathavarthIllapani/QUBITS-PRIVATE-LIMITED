const TOOL_WORKFLOWS = ["assay-potency", "dilution-preparation", "upload", "trend"] as const;
type ToolWorkflow = (typeof TOOL_WORKFLOWS)[number];

export function validateWorkflow(value: unknown): ToolWorkflow {
  return TOOL_WORKFLOWS.find((workflow) => workflow === value) ?? "assay-potency";
}
