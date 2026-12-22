import { vi, it, expect, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Receipt } from "@/components/dashboard/SignDecision";
const verify = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: verify } }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it.each([
  ["matched", "Saved review and calculation match"],
  ["mismatch", "Mismatch"],
  ["pending", "Signature unavailable"],
])("displays %s verification", async (data, text) => {
  verify.mockResolvedValue({ data });
  render(<Receipt id="row" receipt="id" name="Test" time="2026-12-01" />);
  fireEvent.click(screen.getByText("Verify signature"));
  expect(await screen.findByText(new RegExp(text!))).toBeVisible();
});
it("never labels an earlier decision signed", () => {
  render(<Receipt id="row" receipt={null} name={null} time={null} />);
  expect(screen.getByText(/No electronic signature recorded/)).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});
