"use client";

import Link from "next/link";

export default function ShopsError({ retry }: { retry: () => void }) {
  return <section className="directory-content"><div className="directory-empty">
    <h1>Unable to load repair providers</h1>
    <p>Please try again, or browse the repair guides.</p>
    <button className="directory-action" type="button" onClick={retry}>Try again</button>{" "}
    <Link href="/guides">Browse repair guides</Link>
  </div></section>;
}
