import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { themeInitScript } from "@/lib/theme";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "ApplyReach",
  title: {
    default: "ApplyReach | Professor Outreach & Job Application Email Manager",
    template: "%s | ApplyReach",
  },
  description:
    "Organize professor outreach and job application emails with personalized templates, scheduling, reply tracking, and follow-ups in one workspace.",
  robots: {
    index: false,
    follow: false,
  },
  openGraph: {
    type: "website",
    siteName: "ApplyReach",
    title: "ApplyReach | Professor Outreach & Job Application Email Manager",
    description:
      "Organize professor outreach and job application emails with personalized templates, scheduling, reply tracking, and follow-ups in one workspace.",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "ApplyReach | Professor Outreach & Job Application Email Manager",
    description:
      "Organize professor outreach and job application emails with personalized templates, scheduling, reply tracking, and follow-ups in one workspace.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Applies the saved light/dark theme before first paint (no flash). */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full bg-bg font-sans text-text">
        <AppShell>{children}</AppShell>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
