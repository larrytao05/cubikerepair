import Link from "next/link";
import { requireEditor } from "../../../lib/auth/guard";

export default async function Providers() {
  const client = await requireEditor();
  const { data, error } = await client.from("repair_providers").select("id,name,is_listed").order("name").order("id");
  if (error) throw new Error("Unable to load providers.");
  return <section className="editor-page"><div className="editor-toolbar"><h1>Manage providers</h1><Link href="/admin/guides">Manage guides</Link></div><div className="editor-heading"><p>Add and maintain local repair providers.</p><Link className="button" href="/admin/shops/new">New provider</Link></div>{data.length === 0 ? <p className="placeholder">No providers yet.</p> : <ul className="editor-list">{data.map(provider => <li key={provider.id}><div><Link href={`/admin/shops/${provider.id}/edit`}>{provider.name}</Link><span className="tag">{provider.is_listed ? "Listed" : "Hidden"}</span></div></li>)}</ul>}</section>;
}
