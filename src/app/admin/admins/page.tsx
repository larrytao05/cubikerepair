import Link from "next/link";
import { requireEditor } from "../../../lib/auth/guard";
import { listAdmins } from "../../../lib/admins/service";
import { SignOut } from "../../login/sign-out";
import { AddAdminForm } from "./add-admin-form";

const MAX_PAGE = 50_001;

function parsePage(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 && page <= MAX_PAGE ? page : 1;
}

function pageHref(page: number) {
  return `/admin/admins?page=${page}`;
}

export default async function AdminsPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  await requireEditor();
  const page = parsePage((await searchParams).page);
  let admins: Awaited<ReturnType<typeof listAdmins>> | null = null;
  try {
    admins = await listAdmins({ page });
  } catch {}

  return <section className="editor-page admin-page">
    <div className="editor-toolbar"><h1>Manage admins</h1><div className="editor-toolbar-actions"><SignOut /></div></div>
    <Link className="back" href="/admin/guides" prefetch={false}>← Manage guides</Link>
    <div className="admin-intro"><p>All admins have the same access to edit guides.</p><p>Grant access by email. They will use the existing six-digit sign-in code flow.</p></div>
    <section className="admin-add-section" aria-labelledby="add-admin-heading">
      <h2 id="add-admin-heading">Add an admin</h2>
      <AddAdminForm />
    </section>
    <section className="admin-list-section" aria-labelledby="approved-admins-heading">
      <div className="section-heading"><h2 id="approved-admins-heading">Approved admins</h2></div>
      {!admins ? <p className="placeholder" role="alert">Unable to load admins right now. Try again later.</p> : admins.admins.length === 0 && page > 1 ? <p className="placeholder">This page is out of range. <Link href={pageHref(1)} prefetch={false}>Go to the first page</Link>.</p> : admins.admins.length === 0 ? <p className="placeholder">No admins are listed yet.</p> : <>
        <ul className="admin-list">{admins.admins.map((admin) => <li key={`${admin.email}-${admin.added_at}`}><span>{admin.email}</span><time dateTime={admin.added_at}>Added {new Date(admin.added_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })}</time></li>)}</ul>
        {(page > 1 || admins.hasNext) && <nav className="pagination" aria-label="Admin pages">
          {page > 1 && <Link href={pageHref(page - 1)} prefetch={false}>Previous</Link>}
          <span>Page {page}</span>
          {admins.hasNext && <Link href={pageHref(page + 1)} prefetch={false}>Next</Link>}
        </nav>}
      </>}
    </section>
  </section>;
}
