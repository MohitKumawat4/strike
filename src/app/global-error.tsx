/* ═══════════════════════════════════════════════════════════════════════════
 * Next.js App Router Global Error Boundary
 * Captures unhandled React render errors and displays a plain-English fallback.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#f5f6f0",
          color: "#1e2821",
          fontFamily: "system-ui, -apple-system, sans-serif",
          padding: 24,
        }}
      >
        <div
          style={{
            maxWidth: 420,
            width: "100%",
            background: "#fffefa",
            border: "1px solid #dee4d4",
            borderRadius: 16,
            padding: 28,
            textAlign: "center",
          }}
        >
          <h2 style={{ margin: "0 0 8px", fontSize: "1.2rem" }}>Something went wrong</h2>
          <p style={{ margin: "0 0 18px", fontSize: "0.88rem", color: "#66715c", lineHeight: 1.5 }}>
            We hit an unexpected issue while loading this page. Please try again.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              background: "#1e2821",
              color: "#d6f58a",
              border: 0,
              borderRadius: 9,
              padding: "10px 18px",
              fontWeight: 700,
              fontSize: "0.86rem",
              cursor: "pointer",
            }}
          >
            Try Again
          </button>
        </div>
      </body>
    </html>
  );
}
