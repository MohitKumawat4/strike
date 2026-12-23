/* ═══════════════════════════════════════════════════════════════════════════
 * Sentry Server-Side Instrumentation (Node.js Runtime)
 *
 * Captures API route errors, Server Component errors, background job failures,
 * traces, and structured console logs.
 * ═══════════════════════════════════════════════════════════════════════════ */

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.VERCEL_ENV || process.env.NODE_ENV,
  release: process.env.VERCEL_GIT_COMMIT_SHA,

  // Capture 100% of traces locally for verification, 10% in production
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,

  integrations: [
    Sentry.consoleLoggingIntegration({ levels: ["info", "warn", "error"] }),
  ],
});
