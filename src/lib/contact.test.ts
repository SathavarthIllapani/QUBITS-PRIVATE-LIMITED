import { describe, expect, it } from "vitest";

import { buildMailtoUrl, configuredContactEmail } from "@/lib/contact";

describe("configuredContactEmail", () => {
  it("accepts a valid address and trims it", () => {
    expect(configuredContactEmail("  hello@example.com ")).toBe("hello@example.com");
  });
  it("rejects empty, malformed or non-string values", () => {
    expect(configuredContactEmail("")).toBeNull();
    expect(configuredContactEmail("not-an-email")).toBeNull();
    expect(configuredContactEmail(undefined)).toBeNull();
  });
});

describe("buildMailtoUrl", () => {
  it("encodes subject and body", () => {
    const url = buildMailtoUrl("hello@example.com", {
      name: "A. Analyst",
      topic: "Report a problem",
      message: "It broke & I need help",
    });
    expect(url.startsWith("mailto:hello@example.com?subject=")).toBe(true);
    expect(url).toContain(encodeURIComponent("[Qubits Lab Calculator] Report a problem"));
    expect(url).toContain(encodeURIComponent("It broke & I need help"));
    expect(url).toContain(encodeURIComponent("— A. Analyst"));
  });
  it("strips line breaks from the subject and name", () => {
    const url = buildMailtoUrl("hello@example.com", {
      name: "A\r\nBcc: x@y.z",
      topic: "Hi\nthere",
      message: "m",
    });
    expect(decodeURIComponent(url)).not.toMatch(/subject=[^&]*\n/);
    expect(url).not.toContain("%0D%0ABcc");
  });
});
