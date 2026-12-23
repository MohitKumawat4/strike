/* ═══════════════════════════════════════════════════════════════════════════
 * Sentry Client Instrumentation (Next.js App Router + Turbopack)
 *
 * Captures client-side exceptions, traces, warnings/errors logs, and Session
 * Replay with zero client-visible Sentry UI or branding.
 * ═══════════════════════════════════════════════════════════════════════════ */

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,

  // Capture 100% of traces locally for verification, 10% in production
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,

  integrations: [
    Sentry.replayIntegration(),
    Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
  ],

  // Session Replay: 10% of normal sessions, 100% of sessions with an error
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
