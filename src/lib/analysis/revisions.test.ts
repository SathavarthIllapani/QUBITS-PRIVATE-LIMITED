import { describe, expect, it } from "vitest";

import { describeRevision } from "@/lib/analysis/revisions";

describe("describeRevision", () => {
  it("describes lifecycle events", () => {
    expect(describeRevision("create", [])).toBe("Document analysed and saved");
    expect(describeRevision("delete", [])).toBe("Record deleted");
    expect(describeRevision("baseline", [])).toMatch(/History started/);
  });
  it("lists changed fields in plain language and hides updated_at", () => {
    expect(describeRevision("update", ["outputs", "status", "updated_at", "values"])).toBe(
      "Updated: results, status, input values",
    );
    expect(describeRevision("update", ["updated_at"])).toBe("Updated");
    expect(describeRevision("update", ["something_new"])).toBe("Updated: something_new");
  });
});
