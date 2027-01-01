import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyEmailPanel, VerifyingCard } from "./VerifyEmailPanel";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Verify your email to finish setting up your ApplyReach account.",
};

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerifyingCard />}>
      <VerifyEmailPanel />
    </Suspense>
  );
}
