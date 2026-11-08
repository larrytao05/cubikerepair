import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { listPublishedGuides } from "../../lib/guides/queries";
import LinkStatus from "../link-status";

function pageUrl(query: string, page: number) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  params.set("page", String(page));
  return `/guides?${params}`;
}

export default async function GuidesPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}) {
  await connection();
  const params = await searchParams;
  const { guides, count, query, page, totalPages } = await listPublishedGuides({
    query: typeof params.q === "string" ? params.q : "",
    page: typeof params.page === "string" ? params.page : "1",
  });
  const outOfRange = page > 1 && page > totalPages;

  return (
    <>
      <section className="landing-hero" aria-labelledby="title">
        <div className="hero-copy">
          <h1 id="title">Bike repair guides</h1>
          <p>Know what needs fixing? Choose a guide and work through the repair beside your bike.</p>
        </div>
        <figure className="wheel-plate">
          <Image src="/images/wheel.svg" alt="" width={470} height={330} priority />
          <figcaption><span>Tire and valve</span><span>Start with the wheel</span></figcaption>
        </figure>
      </section>
      <section className="picker" aria-labelledby="repairs">
        <div className="section-heading"><h2 id="repairs">Choose a repair</h2><span>{count} {count === 1 ? "guide" : "guides"}</span></div>
        <form key={JSON.stringify([query, page])} className="guide-search" action="/guides" method="get" role="search">
          <label htmlFor="guide-query">Search guide titles</label>
          <div className="search-controls">
            <input id="guide-query" name="q" type="search" defaultValue={query} maxLength={100} />
            <button className="button" type="submit">Search</button>
            {query && <Link href="/guides" prefetch={false}>Clear search<LinkStatus /></Link>}
          </div>
        </form>
        {outOfRange ? (
          <p className="placeholder">This page is out of range. <Link href={pageUrl(query, 1)} prefetch={false}>Go to the first page<LinkStatus /></Link>.</p>
        ) : count === 0 ? (
          <p className="placeholder">{query ? "No guides match your search." : "No repair guides are available yet."}</p>
        ) : (
          <>
            <div className="repair-list">
              {guides.map((guide) => (
                <Link className="repair-ticket" href={`/guides/${guide.slug}`} key={guide.id}>
                  <span className="ticket-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="23" r="15"/><circle cx="24" cy="23" r="10"/><path d="M24 37v-8m-3 1h6"/></svg></span>
                  <span className="ticket-copy"><strong>{guide.title}</strong><span>{guide.summary}</span><span className="tag">{guide.difficulty}</span></span>
                  <span className="ticket-action">Open guide <span aria-hidden="true">→</span></span>
                </Link>
              ))}
            </div>
            {totalPages > 1 && <nav className="pagination" aria-label="Guide pages">
              {page > 1 && <Link href={pageUrl(query, page - 1)} prefetch={false}>Previous<LinkStatus /></Link>}
              <span>Page {page} of {totalPages}</span>
              {page < totalPages && <Link href={pageUrl(query, page + 1)} prefetch={false}>Next<LinkStatus /></Link>}
            </nav>}
          </>
        )}
      </section>
    </>
  );
}
