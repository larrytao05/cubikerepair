import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import LinkStatus from "./link-status";

export const metadata: Metadata = {
  title: "Ithaca Bike Repair",
  description: "Bike repair guides for Ithaca cyclists.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        <header className="site-header">
          <div className="wrap header-inner">
            <Link className="brand" href="/guides" prefetch={false}>
              <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="12" /><circle cx="18" cy="18" r="3" /><path d="m10 10 6 6m4 4 6 6m0-16-6 6m-4 4-6 6" /></svg>
              Ithaca Bike Repair<LinkStatus />
            </Link>
            <nav className="site-nav" aria-label="Main navigation">
              <Link href="/guides" prefetch={false}>Repairs<LinkStatus /></Link>
              <Link href="/shops" prefetch={false}>Find repair<LinkStatus /></Link>
              <Link href="/admin/guides" prefetch={false}>Manage guides<LinkStatus /></Link>
            </nav>
          </div>
        </header>
        <main className="wrap" id="main" tabIndex={-1}>{children}</main>
        <footer className="site-footer wrap"><span>Ithaca Bike Repair</span></footer>
      </body>
    </html>
  );
}
