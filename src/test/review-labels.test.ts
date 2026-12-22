import { it, expect } from "vitest";
import { version, reviewerName, weightWarning, badge } from "@/lib/calculators/review-labels";
it("falls back to short identifiers without inventing versions", () => {
  expect(version("123456789")).toBe("#12345678");
  expect(reviewerName("123456789")).toBe("Account 12345678");
  expect(badge("approved")).not.toBe(badge("rejected"));
});
it("warns at 1 kg only for weighing", () => {
  expect(weightWarning("solution-weighing", { weightMg: 999999 })).toBeNull();
  expect(weightWarning("solution-weighing", { weightMg: 1000000 })).toContain("1 kg");
  expect(weightWarning("solution-weighing", { weightG: 12000 })).toContain("potency");
  expect(weightWarning("other", { weightG: 12000 })).toBeNull();
});
