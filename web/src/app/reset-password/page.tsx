import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordCard, ResetPasswordPanel } from "./ResetPasswordPanel";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Choose a new password for your ApplyReach account.",
};

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordCard token={null} />}>
      <ResetPasswordPanel />
    </Suspense>
  );
}
