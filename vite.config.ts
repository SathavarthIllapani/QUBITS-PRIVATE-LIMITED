import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import { nitro } from "nitro/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command }) => {
  const preset = process.env["NITRO_PRESET"] || (process.env["VERCEL"] ? "vercel" : undefined);
  // Vercel supplies these as a pair through its Supabase integration.
  // Keep local dev settings independent of the hosted build.
  if (command === "build" && process.env["VERCEL"] === "1") {
    const url = process.env["SUPABASE_URL"]?.trim().replace(/\/+$/, "");
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]?.trim();
    const linkedUrl = process.env["NEXT_PUBLIC_SUPABASE_URL"]?.trim().replace(/\/+$/, "");
    if (
      !url ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) ||
      (linkedUrl && linkedUrl !== url)
    ) {
      throw new Error("Check that the server and Vercel integration use the same Supabase URL.");
    }
    if (!key || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) {
      throw new Error("Set SUPABASE_PUBLISHABLE_KEY to the project's public publishable key.");
    }
    process.env["VITE_SUPABASE_URL"] = url;
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = key;
  }

  return {
    resolve: {
      tsconfigPaths: true,
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    server: {
      host: "::",
      port: 8080,
    },
    plugins: [
      tailwindcss(),

      tanstackStart({
        server: { entry: "server" },
      }),
      ...(command === "build" ? [nitro(preset ? { preset } : {})] : []),
      viteReact(),
    ],
  };
});
