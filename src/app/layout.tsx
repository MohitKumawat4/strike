import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { ThemeProvider } from "./theme-provider";
import { VisitorTracker } from "./_components/visitor-tracker";

export const metadata: Metadata = {
  metadataBase: new URL("https://strike.mohitkumawat.in"),
  title: "Strike — Stay in the loop. Out of the inbox.",
  description: "Less noise. Clear priorities. Important emails summarized and delivered straight to WhatsApp.",
  icons: {
    icon: "/favicon.png?v=2",
    apple: "/logo.png?v=2",
  },
  openGraph: {
    title: "Strike — Stay in the loop. Out of the inbox.",
    description: "Less noise. Clear priorities. Email intelligence that gives your attention back.",
    url: "https://strike.mohitkumawat.in",
    siteName: "Strike",
    type: "website",
    images: [
      {
        url: "/brand-lockup.png?v=2",
        width: 1200,
        height: 630,
        alt: "Strike — Your inbox, distilled. Important emails summarized and delivered straight to WhatsApp.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Strike — Stay in the loop. Out of the inbox.",
    description: "Less noise. Clear priorities. Email intelligence that gives your attention back.",
    images: ["/brand-lockup.png?v=2"],
  },
  verification: {
    google: "RehSgEh4ekxxHcbGX34QIWsDzMA3VXm56r-ezzNDhZw",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
        <Suspense fallback={null}>
          <VisitorTracker />
        </Suspense>
      </body>
    </html>
  );
}
