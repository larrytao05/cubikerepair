import Link from "next/link";
import { redirect } from "next/navigation";
import { editorAccess } from "../../../lib/auth/guard";
import { SignOut } from "../../login/sign-out";
export default async function AccessRequired() {
  const access = await editorAccess();
  if (access.kind === "anonymous") redirect("/login");
  if (access.kind === "editor") redirect("/admin/guides");
  return <section className="auth-page"><h1>Editor access required</h1><p>Your account does not have active editor access. Contact a maintainer for help.</p><SignOut /><Link href="/guides">Browse repair guides</Link></section>;
}
