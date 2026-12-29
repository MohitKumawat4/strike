import type { Metadata } from "next";
import localFont from "next/font/local";
import LandingCoordinator from "./_components/landing-coordinator";

const geist = localFont({
  src: "./_fonts/geist-latin.woff2",
  display: "swap",
  variable: "--font-landing",
});

export const metadata: Metadata = {
  title: "Strike — Stay in the loop. Out of the inbox.",
  description: "Your inbox, distilled. Strike finds the emails that matter and turns them into clear, actionable briefs, delivered straight to WhatsApp.",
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
};

export default function LandingPage() {
  return <div className={geist.variable}><LandingCoordinator /></div>;
}
