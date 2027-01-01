import type { Metadata } from "next";
import { SignupPanel } from "./SignupPanel";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Create an ApplyReach account to organize professor outreach and job applications.",
};

export default function SignupPage() {
  return <SignupPanel />;
}
