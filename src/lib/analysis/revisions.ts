const FIELD_LABELS: Record<string, string> = {
  calculator_id: "calculator",
  values: "input values",
  outputs: "results",
  verdicts: "verdicts",
  status: "status",
  summary: "summary",
  suggestions: "extracted suggestions",
  file_name: "file name",
  mime_type: "file type",
  storage_path: "file location",
};

/** Plain-language description of one history entry. */
export function describeRevision(action: string, changedFields: string[]): string {
  switch (action) {
    case "baseline":
      return "History started — existing record captured";
    case "create":
      return "Document analysed and saved";
    case "delete":
      return "Record deleted";
    default: {
      const names = changedFields
        .filter((field) => field !== "updated_at")
        .map((field) => FIELD_LABELS[field] ?? field);
      return names.length > 0 ? `Updated: ${names.join(", ")}` : "Updated";
    }
  }
}
