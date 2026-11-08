import type { GuideDocument } from "../../../lib/guides/content";
import type { getEditorGuide } from "../../../lib/guides/editor-queries";

type Row = NonNullable<Awaited<ReturnType<typeof getEditorGuide>>>;
export function emptyDocument(): GuideDocument {
  return {
    slug: "",
    title: "",
    summary: "",
    introduction: "",
    difficulty: "beginner",
    compatibility_title: null,
    compatibility_text: null,
    compatibility_example: null,
    compatibility_image_path: null,
    compatibility_image_alt: null,
    compatibility_image_caption: null,
    help_text: null,
    help_url: null,
    help_link_label: null,
    source_url: null,
    source_label: null,
    supplies: [],
    steps: [],
    pre_ride_checks: [],
  };
}
export function documentFromRow(row: Row): GuideDocument {
  if (
    row.difficulty !== "beginner" &&
    row.difficulty !== "intermediate" &&
    row.difficulty !== "advanced"
  )
    throw new Error("Invalid guide difficulty.");
  return {
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    introduction: row.introduction,
    difficulty: row.difficulty,
    compatibility_title: row.compatibility_title,
    compatibility_text: row.compatibility_text,
    compatibility_example: row.compatibility_example,
    compatibility_image_path: row.compatibility_image_path,
    compatibility_image_alt: row.compatibility_image_alt,
    compatibility_image_caption: row.compatibility_image_caption,
    help_text: row.help_text,
    help_url: row.help_url,
    help_link_label: row.help_link_label,
    source_url: row.source_url,
    source_label: row.source_label,
    supplies: row.guide_supplies.map((s) => {
      if (s.kind !== "tool" && s.kind !== "part")
        throw new Error("Invalid supply kind.");
      return {
        key: s.id,
        kind: s.kind,
        name: s.name,
        quantity_note: s.quantity_note,
        compatibility_note: s.compatibility_note,
      };
    }),
    steps: row.guide_steps.map((s) => ({
      key: s.id,
      title: s.title,
      body: s.body,
      image_path: s.image_path,
      image_alt: s.image_alt,
      image_caption: s.image_caption,
      reference_url: s.reference_url,
      reference_label: s.reference_label,
    })),
    pre_ride_checks: row.pre_ride_checks,
  };
}
