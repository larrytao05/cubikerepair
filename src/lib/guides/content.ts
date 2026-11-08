export type Difficulty = "beginner" | "intermediate" | "advanced";
export type SupplyKind = "part" | "tool";

export function isHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function isLegacyImagePath(value: string): boolean {
  return /^\/images\/guides\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(value);
}

export function isGuideMediaPath(value: string): boolean {
  return /^\/guide-media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/.test(value);
}

function isImagePath(value: string): boolean {
  return isLegacyImagePath(value) || isGuideMediaPath(value);
}

export function invalid(field: string): never {
  throw new Error(`Invalid published guide content: ${field}.`);
}
export function required(value: string, field: string) {
  if (!value.trim()) invalid(field);
}
export function optional(value: string | null, field: string) {
  if (value !== null) required(value, field);
}
export function pair(a: string | null, b: string | null, field: string) {
  optional(a, field);
  optional(b, field);
  if ((a === null) !== (b === null)) invalid(field);
}
export function url(value: string | null, field: string) {
  if (value === null) return;
  if (!isHttpsUrl(value)) invalid(field);
}
export function image(path: string | null, alt: string | null, caption: string | null, field: string) {
  pair(path, alt, field);
  optional(caption, field);
  if (caption !== null && path === null) invalid(field);
  if (path !== null && !isImagePath(path)) invalid(field);
}
export function difficulty(value: string): Difficulty {
  if (value !== "beginner" && value !== "intermediate" && value !== "advanced") invalid("difficulty");
  return value;
}

type OptionalText = string | null;
export type GuideDocument = {
  slug: string; title: string; summary: string; introduction: string; difficulty: Difficulty;
  compatibility_title: OptionalText; compatibility_text: OptionalText; compatibility_example: OptionalText;
  compatibility_image_path: OptionalText; compatibility_image_alt: OptionalText; compatibility_image_caption: OptionalText;
  help_text: OptionalText; help_url: OptionalText; help_link_label: OptionalText; source_url: OptionalText; source_label: OptionalText;
  supplies: { key: string; kind: SupplyKind; name: string; quantity_note: OptionalText; compatibility_note: OptionalText }[];
  steps: { key: string; title: string; body: string; image_path: OptionalText; image_alt: OptionalText; image_caption: OptionalText; reference_url: OptionalText; reference_label: OptionalText }[];
  pre_ride_checks: string[];
};

type DocumentResult = { kind: "valid"; document: GuideDocument } | { kind: "invalid"; errors: Record<string, string> };

export function parseGuideDocument(value: unknown, status: "draft" | "published"): DocumentResult {
  const errors: Record<string, string> = {};
  const object = (input: unknown, field: string): Record<string, unknown> => {
    if (input !== null && typeof input === "object" && !Array.isArray(input)) return Object.fromEntries(Object.entries(input));
    errors[field] = "Expected an object.";
    return {};
  };
  const text = (input: unknown, field: string): string => {
    if (typeof input === "string") return input;
    errors[field] = "Expected text.";
    return "";
  };
  const opt = (input: unknown, field: string): OptionalText => {
    if (input === undefined || input === null) return null;
    const result = text(input, field);
    return result.trim() ? result : null;
  };
  const array = (input: unknown, field: string, limit: number): unknown[] => {
    if (!Array.isArray(input)) { errors[field] = "Expected an array."; return []; }
    if (input.length > limit) errors[field] = `Maximum ${limit} rows.`;
    return input;
  };
  const link = (address: OptionalText, label: OptionalText, addressField: string, labelField: string) => {
    if (address !== null && !isHttpsUrl(address)) errors[addressField] = "Enter a valid HTTPS URL.";
    if (address === null && label !== null) errors[addressField] = "A URL is required.";
    if (address !== null && label === null) errors[labelField] = "A label is required.";
  };
  const picture = (path: OptionalText, alt: OptionalText, caption: OptionalText, pathField: string, altField: string) => {
    if (path !== null && !isImagePath(path)) errors[pathField] = "Enter a valid image path.";
    if (path === null && (alt !== null || caption !== null)) errors[pathField] = "An image is required.";
    if (path !== null && alt === null) errors[altField] = "Alt text is required.";
  };
  const source = object(value, "document");
  const slug = text(source.slug, "slug"), title = text(source.title, "title");
  const summary = text(source.summary, "summary"), introduction = text(source.introduction, "introduction");
  const rawDifficulty = text(source.difficulty, "difficulty");
  const chosenDifficulty: Difficulty = rawDifficulty === "intermediate" || rawDifficulty === "advanced" ? rawDifficulty : "beginner";
  if (!["beginner", "intermediate", "advanced"].includes(rawDifficulty)) errors.difficulty = "Choose a difficulty.";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 100) errors.slug = "Enter a valid slug.";
  if (!title.trim() || [...title].length > 80) errors.title = "A title of at most 80 characters is required.";
  if ([...summary].length > 280 || (status === "published" && !summary.trim())) errors.summary = "A summary of at most 280 characters is required for publication.";
  if (status === "published" && !introduction.trim()) errors.introduction = "An introduction is required for publication.";
  const compatibility_title = opt(source.compatibility_title, "compatibility_title"), compatibility_text = opt(source.compatibility_text, "compatibility_text"), compatibility_example = opt(source.compatibility_example, "compatibility_example");
  const compatibility_image_path = opt(source.compatibility_image_path, "compatibility_image_path"), compatibility_image_alt = opt(source.compatibility_image_alt, "compatibility_image_alt"), compatibility_image_caption = opt(source.compatibility_image_caption, "compatibility_image_caption");
  const help_text = opt(source.help_text, "help_text"), help_url = opt(source.help_url, "help_url"), help_link_label = opt(source.help_link_label, "help_link_label"), source_url = opt(source.source_url, "source_url"), source_label = opt(source.source_label, "source_label");
  link(help_url, help_link_label, "help_url", "help_link_label"); link(source_url, source_label, "source_url", "source_label");
  picture(compatibility_image_path, compatibility_image_alt, compatibility_image_caption, "compatibility_image_path", "compatibility_image_alt");
  const supplies = array(source.supplies, "supplies", 30).map((item, i) => {
    const row = object(item, `supplies.${i}`), key = text(row.key, `supplies.${i}.key`), name = text(row.name, `supplies.${i}.name`);
    const kind: SupplyKind = row.kind === "part" ? "part" : "tool";
    if (row.kind !== "part" && row.kind !== "tool") errors[`supplies.${i}.kind`] = "Choose a supply kind.";
    if (!key.trim()) errors[`supplies.${i}.key`] = "A row key is required.";
    if (status === "published" && !name.trim()) errors[`supplies.${i}.name`] = "A name is required.";
    return { key, kind, name, quantity_note: opt(row.quantity_note, `supplies.${i}.quantity_note`), compatibility_note: opt(row.compatibility_note, `supplies.${i}.compatibility_note`) };
  });
  const steps = array(source.steps, "steps", 30).map((item, i) => {
    const field = `steps.${i}`, row = object(item, field), key = text(row.key, `${field}.key`), title = text(row.title, `${field}.title`), body = text(row.body, `${field}.body`);
    const image_path = opt(row.image_path, `${field}.image_path`), image_alt = opt(row.image_alt, `${field}.image_alt`), image_caption = opt(row.image_caption, `${field}.image_caption`), reference_url = opt(row.reference_url, `${field}.reference_url`), reference_label = opt(row.reference_label, `${field}.reference_label`);
    if (!key.trim()) errors[`${field}.key`] = "A row key is required.";
    if (status === "published" && !title.trim()) errors[`${field}.title`] = "A title is required.";
    if ([...body].length > 10000 || (status === "published" && !body.trim())) errors[`${field}.body`] = "A body of at most 10,000 characters is required for publication.";
    picture(image_path, image_alt, image_caption, `${field}.image_path`, `${field}.image_alt`); link(reference_url, reference_label, `${field}.reference_url`, `${field}.reference_label`);
    return { key, title, body, image_path, image_alt, image_caption, reference_url, reference_label };
  });
  const pre_ride_checks = array(source.pre_ride_checks, "pre_ride_checks", 20).map((item, i) => {
    const check = text(item, `pre_ride_checks.${i}`);
    if (status === "published" && !check.trim()) errors[`pre_ride_checks.${i}`] = "A final check is required.";
    return check;
  });
  for (const [field, rows] of [["supplies", supplies], ["steps", steps]] as const) {
    if (new Set(rows.map(row => row.key)).size !== rows.length) errors[field] = "Row keys must be unique.";
    if (status === "published" && rows.length === 0) errors[field] = "Add at least one row.";
  }
  if (status === "published" && !pre_ride_checks.length) errors.pre_ride_checks = "Add a final check.";
  if (Object.keys(errors).length) return { kind: "invalid", errors };
  return { kind: "valid", document: { slug, title, summary, introduction, difficulty: chosenDifficulty, compatibility_title, compatibility_text, compatibility_example, compatibility_image_path, compatibility_image_alt, compatibility_image_caption, help_text, help_url, help_link_label, source_url, source_label, supplies, steps, pre_ride_checks } };
}
