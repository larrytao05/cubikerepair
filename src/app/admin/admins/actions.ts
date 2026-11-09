"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addAdmin } from "../../../lib/admins/service";
import { editorAccess } from "../../../lib/auth/guard";

export type AddAdminState = { email: string; message: string; kind: "idle" | "added" | "already_enabled" | "disabled" | "invalid" | "denied" | "unavailable" };

export async function addAdminAction(_state: AddAdminState, form: FormData): Promise<AddAdminState> {
  const value = form.get("email");
  const email = typeof value === "string" ? value : "";
  let access: Awaited<ReturnType<typeof editorAccess>>;
  try {
    access = await editorAccess({ preserveInvalidSession: true });
  } catch {
    return { email, message: "Unable to verify admin access right now. Try again later.", kind: "unavailable" };
  }
  if (access.kind === "anonymous") redirect("/login");
  if (access.kind === "denied") return { email, message: "You need active admin access to manage admins.", kind: "denied" };
  if (typeof value !== "string") return { email: "", message: "Enter an email address.", kind: "invalid" };

  const result = await addAdmin(email);
  if (result.kind === "added" || result.kind === "already_enabled") revalidatePath("/admin/admins");
  const messages: Record<typeof result.kind, string> = {
    added: "Admin access added. They can sign in with this email by requesting a code on the sign-in page. No email was sent.",
    already_enabled: "This email already has admin access.",
    disabled: "This email has disabled admin access. Contact a maintainer for help.",
    invalid: "Enter a valid email address.",
    denied: "You need active admin access to manage admins.",
    unavailable: "Unable to update admin access right now. Try again later.",
  };
  return { email, message: messages[result.kind], kind: result.kind };
}
