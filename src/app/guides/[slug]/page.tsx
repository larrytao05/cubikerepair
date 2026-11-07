import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { getPublishedGuide } from "../../../lib/guides/queries";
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

function Paragraphs({ text }: { text: string }) {
  return text.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>);
}

function GuideImage({ path, alt, caption }: { path: string; alt: string; caption: string | null }) {
  return <figure className="guide-image">
    {/* Image dimensions are content-dependent; the browser preserves the asset's intrinsic ratio. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={path} alt={alt} />
    {caption && <figcaption>{caption}</figcaption>}
  </figure>;
}

export default async function GuidePage({ params }: Props) {
  const guide = await readGuide((await params).slug);
  if (!guide) notFound();
  const hasCompatibility = guide.compatibility_text || guide.compatibility_example;
  const hasHelp = guide.help_text || guide.help_url;

  return <>
    <Link className="back" href="/guides" prefetch={false}><span aria-hidden="true">←</span> All repairs<LinkStatus /></Link>
    <div className="guide-hero">
      <span className="tag">{guide.difficulty}</span>
      <h1>{guide.title}</h1>
      <div className="guide-introduction"><Paragraphs text={guide.introduction} /></div>
    </div>
    <div className="guide-layout">
      <nav className="guide-nav" aria-label="On this page">
        <p>On this page</p>
        <a href="#prep">Before you start</a>
        <a href="#steps">Repair steps</a>
        <a href="#check">Before you ride</a>
        {hasHelp && <a href="#help">Local help</a>}
      </nav>
      <div className="guide-content">
        <section id="prep" aria-labelledby="prep-title">
          <h2 id="prep-title">Before you start</h2>
          <div className="prep-grid">
            <div className="prep-panel">
              <h3>What you’ll need</h3>
              <ul className="checklist">
                {guide.supplies.map((supply) => <li key={supply.id}><label><input type="checkbox" /><span>{supply.name}{supply.quantity_note && <span className="supply-note">{supply.quantity_note}</span>}{supply.compatibility_note && <span className="supply-note">{supply.compatibility_note}</span>}</span></label></li>)}
              </ul>
            </div>
            {hasCompatibility && <div className="prep-panel fit-panel">
              {guide.compatibility_title && <h3>{guide.compatibility_title}</h3>}
              {guide.compatibility_text && <Paragraphs text={guide.compatibility_text} />}
              {guide.compatibility_example && <p><strong>Example</strong> {guide.compatibility_example}</p>}
            </div>}
          </div>
          {guide.compatibility_image_path && guide.compatibility_image_alt && <GuideImage path={guide.compatibility_image_path} alt={guide.compatibility_image_alt} caption={guide.compatibility_image_caption} />}
        </section>
        <section id="steps" aria-labelledby="steps-title">
          <h2 id="steps-title">Repair steps</h2>
          <ol className="steps">
            {guide.steps.map((step, index) => <li key={step.id}><span className="step-number" aria-hidden="true">{index + 1}</span><div>
              <h3>{step.title}</h3>
              <Paragraphs text={step.body} />
              {step.image_path && step.image_alt && <GuideImage path={step.image_path} alt={step.image_alt} caption={step.image_caption} />}
              {step.reference_url && step.reference_label && <a className="step-reference" href={step.reference_url}>{step.reference_label}</a>}
            </div></li>)}
          </ol>
        </section>
        <section className="ride-check" id="check" aria-labelledby="check-title">
          <h2 id="check-title">Before you ride</h2>
          <ul className="checklist">{guide.pre_ride_checks.map((check, index) => <li key={index}><label><input type="checkbox" /><span>{check}</span></label></li>)}</ul>
        </section>
        {hasHelp && <aside className="help-panel" id="help" aria-labelledby="help-title">
          <h2 id="help-title">Need a part or a hand?</h2>
          {guide.help_text && <Paragraphs text={guide.help_text} />}
          {guide.help_url && guide.help_link_label && <a className="button" href={guide.help_url}>{guide.help_link_label} <span aria-hidden="true">↗</span></a>}
        </aside>}
        {guide.source_url && guide.source_label && <p className="guide-source"><a href={guide.source_url}>{guide.source_label}</a></p>}
      </div>
    </div>
  </>;
}
