import { redirect } from "next/navigation";
import { requireEditor } from "../../lib/auth/guard";
export default async function Admin() { await requireEditor(); redirect("/admin/guides"); }
