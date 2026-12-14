import { createFileRoute } from "@tanstack/react-router";
import { Copy, Mail, MapPin } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { company } from "@/lib/company";
import { buildMailtoUrl, CONTACT_TOPICS, configuredContactEmail } from "@/lib/contact";

const contactEmail = configuredContactEmail(import.meta.env["VITE_CONTACT_EMAIL"]);

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact | Qubits Private Limited" },
      {
        name: "description",
        content:
          "How to reach Qubits Private Limited: registered office details and how to send us a message.",
      },
    ],
    links: [{ rel: "canonical", href: "https://qubitsprivatelimited.vercel.app/contact" }],
  }),
  component: ContactPage,
});

function ContactPage() {
  const [name, setName] = useState("");
  const [topic, setTopic] = useState<string>(CONTACT_TOPICS[0]);
  const [message, setMessage] = useState("");

  async function copyEmail() {
    if (!contactEmail) return;
    try {
      await navigator.clipboard.writeText(contactEmail);
      toast.success("Email address copied.");
    } catch {
      toast.error("Could not copy — please select the address and copy it manually.");
    }
  }

  function openMailApp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contactEmail) return;
    window.location.href = buildMailtoUrl(contactEmail, { name, topic, message });
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <header className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          Contact us
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
          Questions about the Lab Calculator, your account, or your data? Get in touch.
        </p>
      </header>

      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
            <MapPin className="h-4 w-4 text-primary" aria-hidden="true" /> Registered office
          </h2>
          <address className="mt-3 text-sm leading-relaxed text-muted-foreground not-italic">
            {company.name}
            <br />
            {company.registeredAddress}
          </address>
          <p className="mt-3 text-xs text-muted-foreground">
            CIN {company.cin} · {company.roc}
          </p>
        </section>

        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
            <Mail className="h-4 w-4 text-primary" aria-hidden="true" /> Email
          </h2>
          {contactEmail ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a
                href={`mailto:${contactEmail}`}
                className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                {contactEmail}
              </a>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 text-muted-foreground"
                aria-label="Copy email address"
                title="Copy email address"
                onClick={() => void copyEmail()}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Our email address is being set up. For now, please write to the registered office.
            </p>
          )}
        </section>
      </div>

      {contactEmail ? (
        <section className="mt-8 rounded-xl border border-border bg-card p-6">
          <h2 className="font-display text-lg font-semibold text-foreground">Write to us</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            This opens your email app with the message filled in. Nothing is sent from this page.
          </p>
          <form onSubmit={openMailApp} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="contact-name">Your name</Label>
              <Input
                id="contact-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-topic">Topic</Label>
              <select
                id="contact-topic"
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {CONTACT_TOPICS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-message">Message</Label>
              <Textarea
                id="contact-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={5}
                required
                minLength={10}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Please do not include confidential lab data or passwords in your message.
            </p>
            <Button type="submit">Open email app</Button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
