import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TURNSTILE_SITE_KEY, TurnstileWidget } from "@/components/auth/TurnstileWidget";

describe("TurnstileWidget", () => {
  it("is disabled and renders nothing when no site key is configured", () => {
    expect(TURNSTILE_SITE_KEY).toBeUndefined();
    const { container } = render(<TurnstileWidget onToken={() => {}} resetKey={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});
