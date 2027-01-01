import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginCard, LoginPanel } from "./LoginPanel";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to manage your professor and job application outreach with ApplyReach.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginCard interactive={false} />}>
      <LoginPanel />
    </Suspense>
  );
}
