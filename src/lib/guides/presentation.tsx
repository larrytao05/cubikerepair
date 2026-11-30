import Link from "next/link";
import { isGuideMediaPath, isHttpsUrl, isLegacyImagePath } from "./content";

export type GuidePresentationData = {
  title: string;
  difficulty: string;
  introduction: string;
  compatibility_title: string | null;
  compatibility_text: string | null;
  compatibility_example: string | null;
  compatibility_image_path: string | null;
  compatibility_image_alt: string | null;
  compatibility_image_caption: string | null;
  help_text: string | null;
  help_url: string | null;
  help_link_label: string | null;
  source_url: string | null;
  source_label: string | null;
  supplies: { key: string; name: string; quantity_note: string | null; compatibility_note: string | null }[];
  steps: {
    key: string;
    title: string;
    body: string;
    image_path: string | null;
    image_alt: string | null;
    image_caption: string | null;
    reference_url: string | null;
    reference_label: string | null;
  }[];
  pre_ride_checks: string[];
};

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

function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function imageFor(path: string | null, alt: string | null, caption: string | null) {
  if (!path || (!isLegacyImagePath(path) && !isGuideMediaPath(path)) || !hasText(alt)) return null;
  return { path, alt, caption: hasText(caption) ? caption : null };
}

function linkFor(url: string | null, label: string | null) {
  if (!url || !isHttpsUrl(url) || !hasText(label)) return null;
  return { url, label };
}

export function GuidePresentation({ guide, serviceKey }: { guide: GuidePresentationData; serviceKey?: string }) {
  const supplies = guide.supplies.filter((supply) =>
    [supply.name, supply.quantity_note, supply.compatibility_note].some(hasText),
  );
  const steps = guide.steps.filter((step) =>
    [step.title, step.body].some(hasText) ||
    !!imageFor(step.image_path, step.image_alt, step.image_caption) ||
    !!linkFor(step.reference_url, step.reference_label),
  );
  const checks = guide.pre_ride_checks.filter(hasText);
  const compatibilityImage = imageFor(guide.compatibility_image_path, guide.compatibility_image_alt, guide.compatibility_image_caption);
  const hasCompatibility = hasText(guide.compatibility_title) || hasText(guide.compatibility_text) || hasText(guide.compatibility_example) || !!compatibilityImage;
  const helpLink = linkFor(guide.help_url, guide.help_link_label);
  const hasHelp = hasText(guide.help_text) || !!helpLink;
  const repairLink = serviceKey
    ? <Link className="button" href={`/shops?service=${encodeURIComponent(serviceKey)}`} prefetch={false}>Find someone to fix it</Link>
    : null;
  const sourceLink = linkFor(guide.source_url, guide.source_label);
  const prep = supplies.length > 0 || hasCompatibility;
  const hasSteps = steps.length > 0;
  const hasChecks = checks.length > 0;
  const hasOnPageSections = prep || hasSteps || hasChecks || hasHelp;

  return <>
    <div className="guide-hero">
      <span className="tag">{guide.difficulty}</span>
      {hasText(guide.title) && <h1>{guide.title}</h1>}
      {hasText(guide.introduction) && <div className="guide-introduction"><Paragraphs text={guide.introduction} /></div>}
    </div>
    {(hasOnPageSections || sourceLink || repairLink) && <div className={`guide-layout${hasOnPageSections ? "" : " guide-source-only"}`}>
      {hasOnPageSections && <nav className="guide-nav" aria-label="On this page">
        <p><strong>On this page</strong></p>
        {prep && <a href="#prep">Before you start</a>}
        {hasSteps && <a href="#steps">Repair steps</a>}
        {hasChecks && <a href="#check">Before you ride</a>}
        {hasHelp && <a href="#help">Local help</a>}
      </nav>}
      <div className="guide-content">
        {prep && <section id="prep" aria-labelledby="prep-title">
          <h2 id="prep-title">Before you start</h2>
          <div className="prep-grid">
            {supplies.length > 0 && <div className="prep-panel">
              <h3>What you’ll need</h3>
              <ul className="checklist">
                {supplies.map((supply) => <li key={supply.key}><label><input type="checkbox" /><span>{hasText(supply.name) && supply.name}{hasText(supply.quantity_note) && <span className="supply-note">{supply.quantity_note}</span>}{hasText(supply.compatibility_note) && <span className="supply-note">{supply.compatibility_note}</span>}</span></label></li>)}
              </ul>
            </div>}
            {hasCompatibility && <div className="prep-panel fit-panel">
              {hasText(guide.compatibility_title) && <h3>{guide.compatibility_title}</h3>}
              {hasText(guide.compatibility_text) && <Paragraphs text={guide.compatibility_text} />}
              {hasText(guide.compatibility_example) && <p><strong>Example</strong> {guide.compatibility_example}</p>}
            </div>}
          </div>
          {compatibilityImage && <GuideImage {...compatibilityImage} />}
        </section>}
        {hasSteps && <section id="steps" aria-labelledby="steps-title">
          <h2 id="steps-title">Repair steps</h2>
          <ol className="steps">
            {steps.map((step, index) => {
              const stepImage = imageFor(step.image_path, step.image_alt, step.image_caption);
              const reference = linkFor(step.reference_url, step.reference_label);
              return <li key={step.key}><span className="step-number" aria-hidden="true">{index + 1}</span><div>
              {hasText(step.title) && <h3>{step.title}</h3>}
              {hasText(step.body) && <Paragraphs text={step.body} />}
              {stepImage && <GuideImage {...stepImage} />}
              {reference && <a className="step-reference" href={reference.url}>{reference.label}</a>}
            </div></li>;
            })}
          </ol>
        </section>}
        {hasChecks && <section className="ride-check" id="check" aria-labelledby="check-title">
          <h2 id="check-title">Before you ride</h2>
          <ul className="checklist">{checks.map((check, index) => <li key={index}><label><input type="checkbox" /><span>{check}</span></label></li>)}</ul>
        </section>}
        {hasHelp && <aside className="help-panel" id="help" aria-labelledby="help-title">
          <h2 id="help-title">Need a part or a hand?</h2>
          {hasText(guide.help_text) && <Paragraphs text={guide.help_text} />}
          {helpLink && <a className="button" href={helpLink.url}>{helpLink.label} <span aria-hidden="true">↗</span></a>}
          {repairLink && <p>{repairLink}</p>}
        </aside>}
        {!hasHelp && repairLink && <p>{repairLink}</p>}
        {sourceLink && <p className="guide-source"><a href={sourceLink.url}>{sourceLink.label}</a></p>}
      </div>
    </div>}
  </>;
}
