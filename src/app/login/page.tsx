import type { Metadata } from "next";
import { LoginForm } from "./form";
export const metadata: Metadata = { title: "Editor sign in", robots: { index: false, follow: false } };
export default function LoginPage() {
  return <section className="auth-page"><h1>Editor sign in</h1><p>Enter your approved email address to receive a sign-in code.</p><LoginForm /></section>;
}
