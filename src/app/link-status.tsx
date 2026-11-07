"use client";

import { useLinkStatus } from "next/link";

export default function LinkStatus() {
  const { pending } = useLinkStatus();
  return <span className="link-status" role="status">{pending && <span>Loading repair guides…</span>}</span>;
}
