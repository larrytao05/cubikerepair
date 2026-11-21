import Link from "next/link";
import { listEditorGuides, type EditorStatus } from "../../../lib/guides/editor-queries";
import { SignOut } from "../../login/sign-out";

function pageUrl(query: string, status: EditorStatus, page: number) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (status !== "all") params.set("status", status);
  params.set("page", String(page));
  return `/admin/guides?${params}`;
}

export default async function EditorGuides({ searchParams }: { searchParams: Promise<{ q?: string | string[]; status?: string | string[]; page?: string | string[] }> }) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const status = params.status === "draft" || params.status === "published" ? params.status : "all";
  const parsed = typeof params.page === "string" && /^\d+$/.test(params.page) ? Number(params.page) : 1;
  const page = Number.isSafeInteger(parsed) && parsed > 0 && parsed <= Math.floor((Number.MAX_SAFE_INTEGER - 20) / 20) ? parsed : 1;
  const { guides, count, totalPages } = await listEditorGuides({ query, status, page });
  return <section className="editor-page">
    <div className="editor-toolbar"><h1>Manage guides</h1><div className="editor-toolbar-actions"><Link href="/admin/shops" prefetch={false}>Manage providers</Link><Link href="/admin/admins" prefetch={false}>Manage admins</Link><SignOut /></div></div>
    <div className="editor-heading"><p>Find and update repair guides.</p><Link className="button" href="/admin/guides/new" prefetch={false}>New guide</Link></div>
    <form key={JSON.stringify([query, status, page])} className="editor-search" action="/admin/guides" method="get" role="search">
      <div><label htmlFor="editor-query">Search guide titles</label><input id="editor-query" name="q" type="search" defaultValue={query} maxLength={100} /></div>
      <div><label htmlFor="editor-status">Status</label><select id="editor-status" name="status" defaultValue={status}><option value="all">All guides</option><option value="draft">Draft</option><option value="published">Published</option></select></div>
      <button className="button" type="submit">Search</button>
    </form>
    <div className="section-heading"><h2>Guides</h2><span>{count} {count === 1 ? "guide" : "guides"}</span></div>
    {page > 1 && page > totalPages ? <p className="placeholder">This page is out of range. <Link href={pageUrl(query, status, 1)} prefetch={false}>Go to the first page</Link>.</p> : count === 0 ? <p className="placeholder">{query || status !== "all" ? "No guides match your search and filter." : "No guides yet. Create a guide to get started."}</p> : <>
      <ul className="editor-list">{guides.map(guide => <li key={guide.id}><div><Link href={`/admin/guides/${guide.id}/edit`} prefetch={false}>{guide.title}</Link><span className="tag">{guide.status}</span></div><time dateTime={guide.updated_at}>Updated {new Date(guide.updated_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: "America/New_York" })}</time></li>)}</ul>
      {totalPages > 1 && <nav className="pagination" aria-label="Guide pages">{page > 1 && <Link href={pageUrl(query, status, page - 1)} prefetch={false}>Previous</Link>}<span>Page {page} of {totalPages}</span>{page < totalPages && <Link href={pageUrl(query, status, page + 1)} prefetch={false}>Next</Link>}</nav>}
    </>}
  </section>;
}
