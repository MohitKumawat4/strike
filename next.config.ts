import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  /* config options here */
};

export default withSentryConfig(nextConfig, {
  org: "mohit-kumawat",
  project: "strike",

  // Pass SENTRY_AUTH_TOKEN in CI/Vercel to upload readable production source maps
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,

  // Automatically monitor scheduled crons in vercel.json across Turbopack & App Router
  _experimental: {
    vercelCronsMonitoring: true,
  },

  // Only print source map upload logs in CI
  silent: !process.env.CI,
});
