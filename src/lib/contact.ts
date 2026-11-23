export const CONTACT_TOPICS = [
  "General question",
  "Account or access help",
  "Data deletion or privacy request",
  "Report a problem",
] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns the configured contact email, or null when it is missing or malformed. */
export function configuredContactEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  return EMAIL_PATTERN.test(value) ? value : null;
}

export interface ContactDraft {
  name: string;
  topic: string;
  message: string;
}

/** Builds a mailto: link; line breaks are stripped from header-like fields. */
export function buildMailtoUrl(email: string, draft: ContactDraft): string {
  const clean = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
  const subject = `[Qubits Lab Calculator] ${clean(draft.topic) || "Message"}`;
  const body = `${draft.message.trim()}\n\n— ${clean(draft.name) || "Name not given"}`;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
