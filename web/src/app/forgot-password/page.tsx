import type { Metadata } from "next";
import { ForgotPasswordPanel } from "./ForgotPasswordPanel";

export const metadata: Metadata = {
  title: "Forgot password",
  description: "Request a secure password reset link for your ApplyReach account.",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordPanel />;
}
