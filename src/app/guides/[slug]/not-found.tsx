import Link from "next/link";
import LinkStatus from "../../link-status";

export default function GuideNotFound() {
  return <section className="state-panel">
    <h1>Guide not found</h1>
    <p>We couldn’t find that repair guide. It may no longer be available.</p>
    <Link className="button" href="/guides" prefetch={false}>Browse repair guides<LinkStatus /></Link>
  </section>;
}
