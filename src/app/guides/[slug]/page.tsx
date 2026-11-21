import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { getPublishedGuide } from "../../../lib/guides/queries";
import { GuidePresentation, type GuidePresentationData } from "../../../lib/guides/presentation";
import LinkStatus from "../../link-status";

type Props = { params: Promise<{ slug: string }> };

const readGuide = cache(async (slug: string) => {
  await connection();
  return getPublishedGuide(slug);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = await readGuide((await params).slug);
  if (!guide) notFound();
  return { title: `${guide.title} | Ithaca Bike Repair`, description: guide.summary };
}

export default async function GuidePage({ params }: Props) {
  const guide = await readGuide((await params).slug);
  if (!guide) notFound();
  return <>
    <Link className="back" href="/guides" prefetch={false}><span aria-hidden="true">←</span> All repairs<LinkStatus /></Link>
    <GuidePresentation serviceKey={guide.slug} guide={{
      ...guide,
      supplies: guide.supplies.map((supply) => ({ ...supply, key: supply.id })),
      steps: guide.steps.map((step) => ({ ...step, key: step.id })),
    } satisfies GuidePresentationData} />
  </>;
}
