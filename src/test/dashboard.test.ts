import { it, expect, vi } from "vitest";
import { findMethods, recentActivity, getDocuments, getTrends } from "@/lib/dashboard";
import { CALCULATORS } from "@/lib/calculators/registry";
const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: db }));
it("includes every registered method by default", () =>
  expect(findMethods(" ")).toEqual(CALCULATORS));
it("finds a method by name regardless of case or surrounding spaces", () =>
  expect(findMethods("  SERIAL DILUTION ").map((c) => c.id)).toEqual(["serial-dilution"]));
it("has an empty result for unknown calculators", () =>
  expect(findMethods("unknownxyz")).toEqual([]));
it("does not invent activity for a new account", () => expect(recentActivity([], [])).toEqual([]));
it("sorts documents and reviews together and limits the combined list", () => {
  const files = Array.from({ length: 5 }, (_, i) => ({
    id: String(i),
    file_name: "Report " + i,
    status: "reviewed",
    updated_at: "2026-12-0" + (i + 1) + "T12:00:00Z",
  }));
  const rows = recentActivity(files, [
    { id: "4", analysis_ids: ["1", "2"], created_at: "2026-12-05T18:00:00Z" },
  ]);
  expect(rows.map((r) => r.id)).toEqual(["trend-4", "file-4", "file-3", "file-2", "file-1"]);
});
it("scopes both document counts to the analyst and keeps totals independent of page size", async () => {
  db.eq
    .mockReturnValueOnce(db)
    .mockReturnValueOnce(db)
    .mockReturnValueOnce({ count: 8, error: null });
  db.limit.mockResolvedValueOnce({ data: [], count: 18, error: null });
  expect(await getDocuments("sample")).toEqual({ total: 18, reviewed: 8, items: [] });
  expect(db.eq.mock.calls).toEqual([
    ["user_id", "sample"],
    ["user_id", "sample"],
    ["status", "reviewed"],
  ]);
});
it("does not turn failed trend queries into zero counts", async () => {
  db.limit.mockResolvedValueOnce({ error: new Error("offline"), count: null });
  await expect(getTrends("sample")).rejects.toThrow("Trend history unavailable");
});
