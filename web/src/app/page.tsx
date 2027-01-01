import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { SITE_URL } from "@/lib/site";

const description =
  "Plan personalized professor outreach and job-application emails, schedule follow-ups, track replies, and manage every contact in one workspace with ApplyReach.";

export const metadata: Metadata = {
  title: "Professor Outreach and Job Application Email Tracker | ApplyReach",
  description,
  alternates: { canonical: SITE_URL },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "Professor Outreach and Job Application Email Tracker | ApplyReach",
    description,
    siteName: "ApplyReach",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Professor Outreach and Job Application Email Tracker",
    description,
    images: ["/opengraph-image"],
  },
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}#website`,
      url: SITE_URL,
      name: "ApplyReach",
      description,
      inLanguage: "en",
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}#application`,
      name: "ApplyReach",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: SITE_URL,
      description,
      featureList: [
        "Organize professor and company contacts",
        "Schedule personalized outreach emails",
        "Track replies and follow-ups",
        "Manage job application contacts and CV attachments",
      ],
    },
  ],
};

const features = [
  {
    title: "Professor outreach",
    body: "Keep university and professor contacts together. Import a CSV or spreadsheet, personalize messages with contact details, and plan your academic outreach.",
  },
  {
    title: "Job application follow-up",
    body: "Track companies, roles, recruiter details, and job links alongside your outreach. Add your CV to messages when it is relevant.",
  },
  {
    title: "A clear email workflow",
    body: "Review scheduled messages, manage your queue, see sent emails, and keep replies and follow-ups organized in one workspace.",
  },
];

const steps = [
  {
    title: "Organize your contacts",
    body: "Add professors or companies individually, or import contact details from a CSV or XLSX file.",
  },
  {
    title: "Prepare your message",
    body: "Use reusable templates and contact details to write a personal email for each opportunity.",
  },
  {
    title: "Schedule and follow up",
    body: "Choose when messages should be sent, review the queue, and keep track of replies and next steps.",
  },
];

const faqs = [
  {
    question: "Who is ApplyReach for?",
    answer:
      "ApplyReach is for students and applicants organizing email outreach to university professors, research contacts, or companies and recruiters.",
  },
  {
    question: "Can I send outreach from my own Gmail account?",
    answer:
      "Yes. Connect the Gmail account you want to send from. ApplyReach uses that account for scheduled messages and helps you review the sending queue.",
  },
  {
    question: "Can I import professors and companies?",
    answer:
      "Yes. You can import contact lists from CSV or XLSX files and manage professor and company contacts separately.",
  },
  {
    question: "Does ApplyReach help with replies and follow-ups?",
    answer:
      "ApplyReach brings replies into a dedicated inbox and can schedule follow-ups based on your settings when a contact has not replied.",
  },
];

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
      />
      <div className="min-h-screen bg-bg text-text">
        <header className="border-b border-border bg-surface">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" aria-label="ApplyReach home" className="rounded-md">
              <Logo />
            </Link>
            <nav aria-label="Main navigation" className="hidden items-center gap-6 text-sm text-muted sm:flex">
              <a href="#features" className="hover:text-text">Features</a>
              <a href="#how-it-works" className="hover:text-text">How it works</a>
              <a href="#faq" className="hover:text-text">FAQ</a>
            </nav>
            <div className="flex items-center gap-3">
              <Link href="/login" className="text-sm font-medium text-muted hover:text-text">Sign in</Link>
              <Link
                href="/signup"
                className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-on-accent hover:bg-accent-hover"
              >
                Get started
              </Link>
            </div>
          </div>
        </header>

        <main>
          <section aria-labelledby="hero-title" className="border-b border-border">
            <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
              <div>
                <p className="mb-4 text-xs font-semibold tracking-[0.16em] text-accent uppercase">
                  Thoughtful academic and career outreach
                </p>
                <h1 id="hero-title" className="max-w-3xl text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
                  Make professor outreach and job application follow-ups easier to manage.
                </h1>
                <p className="mt-5 max-w-2xl text-base leading-7 text-muted sm:text-lg">
                  ApplyReach helps you organize contacts, personalize outreach emails, schedule messages from your Gmail account, and keep track of replies—all in one workspace.
                </p>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    href="/signup"
                    className="rounded-md bg-accent px-5 py-3 text-sm font-semibold text-on-accent hover:bg-accent-hover"
                  >
                    Create your workspace
                  </Link>
                  <Link
                    href="/login"
                    className="rounded-md border border-border bg-surface px-5 py-3 text-sm font-semibold text-text hover:bg-bg"
                  >
                    Sign in
                  </Link>
                </div>
                <p className="mt-4 text-xs text-muted">
                  Send with your connected Gmail account. Review your schedule and queue in ApplyReach.
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface p-6 shadow-sm sm:p-8">
                <p className="text-sm font-semibold text-accent">One workspace for the whole process</p>
                <ol className="mt-5 space-y-5">
                  {steps.map((step, index) => (
                    <li key={step.title} className="flex gap-4">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border font-mono text-xs text-muted">
                        {index + 1}
                      </span>
                      <div>
                        <h2 className="text-sm font-semibold">{step.title}</h2>
                        <p className="mt-1 text-sm leading-6 text-muted">{step.body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </section>

          <section id="features" aria-labelledby="features-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-[0.16em] text-accent uppercase">A more organized process</p>
              <h2 id="features-title" className="mt-3 text-3xl font-semibold tracking-tight">
                From first email to reply, keep your outreach in view.
              </h2>
              <p className="mt-4 leading-7 text-muted">
                Reaching out to professors and employers takes preparation. ApplyReach gives you a practical place to manage the contacts, messages, and follow-ups behind each application.
              </p>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {features.map((feature) => (
                <article key={feature.title} className="rounded-lg border border-border bg-surface p-5">
                  <h3 className="text-base font-semibold">{feature.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted">{feature.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section id="how-it-works" aria-labelledby="workflow-title" className="border-y border-border bg-surface">
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 md:grid-cols-[0.8fr_1.2fr] md:py-20">
              <div>
                <p className="text-xs font-semibold tracking-[0.16em] text-accent uppercase">How it works</p>
                <h2 id="workflow-title" className="mt-3 text-3xl font-semibold tracking-tight">
                  Plan personal outreach, not bulk blasts.
                </h2>
                <p className="mt-4 leading-7 text-muted">
                  Build a repeatable application email workflow while keeping control of your contacts, templates, and sending schedule.
                </p>
              </div>
              <ol className="divide-y divide-border rounded-lg border border-border">
                {steps.map((step, index) => (
                  <li key={step.title} className="flex gap-4 p-5">
                    <span className="font-mono text-sm text-accent">0{index + 1}</span>
                    <div>
                      <h3 className="font-semibold">{step.title}</h3>
                      <p className="mt-1 text-sm leading-6 text-muted">{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <section id="faq" aria-labelledby="faq-title" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20">
            <p className="text-xs font-semibold tracking-[0.16em] text-accent uppercase">Frequently asked questions</p>
            <h2 id="faq-title" className="mt-3 text-3xl font-semibold tracking-tight">About ApplyReach</h2>
            <div className="mt-6 divide-y divide-border border-y border-border">
              {faqs.map((faq) => (
                <article key={faq.question} className="py-5">
                  <h3 className="font-semibold">{faq.question}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{faq.answer}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="border-t border-border bg-surface">
            <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-5 px-4 py-12 sm:px-6 md:flex-row md:items-center">
              <div>
                <h2 className="text-2xl font-semibold">Bring your outreach into one clear workflow.</h2>
                <p className="mt-2 text-sm text-muted">Start organizing professor and job application emails with ApplyReach.</p>
              </div>
              <Link
                href="/signup"
                className="shrink-0 rounded-md bg-accent px-5 py-3 text-sm font-semibold text-on-accent hover:bg-accent-hover"
              >
                Get started
              </Link>
            </div>
          </section>
        </main>

        <footer className="border-t border-border">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 text-sm text-muted sm:px-6 md:flex-row md:items-center md:justify-between">
            <Link href="/" aria-label="ApplyReach home" className="w-fit rounded-md">
              <Logo />
            </Link>
            <p>Organize your academic and career outreach with care.</p>
            <div className="flex gap-4">
              <Link href="/login" className="hover:text-text">Sign in</Link>
              <Link href="/signup" className="hover:text-text">Create an account</Link>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
