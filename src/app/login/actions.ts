"use server";
import { redirect } from "next/navigation";
import { authClient } from "../../lib/auth/client";

export type LoginState = { email: string; message: string; sent: boolean };
export async function requestCode(_state: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { email, message: "Enter a valid email address.", sent: false };
  const client = await authClient();
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error && error.status === 429) return { email, sent: true, message: "Please wait before requesting another code." };
  if (error && error.status !== 400 && error.status !== 422) return { email, sent: false, message: "Unable to request a code. Please try again later." };
  return { email, sent: true, message: "If this account can sign in, a code has been sent. Check your email." };
}
export async function verifyCode(_state: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const token = String(form.get("token") ?? "").trim();
  if (!email || !/^\d{6}$/.test(token)) return { email, sent: true, message: "Enter the six-digit code from your email." };
  const client = await authClient();
  const { error } = await client.auth.verifyOtp({ email, token, type: "email" });
  if (error) return { email, sent: true, message: "That code is invalid or expired. Request another and try again." };
  redirect("/admin/guides");
}
export async function signOut(state: string) {
  void state;
  const client = await authClient();
  const { error } = await client.auth.signOut();
  if (error) return "Unable to sign out. Please try again.";
  redirect("/login");
}
