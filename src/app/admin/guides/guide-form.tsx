"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { parseGuideDocument, type GuideDocument } from "../../../lib/guides/content";
import { saveGuide, unpublishGuide } from "./actions";
import { SignOut } from "../../login/sign-out";
import { comparable } from "./form-comparison";
import { GuidePresentation } from "../../../lib/guides/presentation";
import { ImageField } from "./image-field";

type Props = {
  id: string;
  version: number;
  status: "draft" | "published";
  initial: GuideDocument;
};
type Check = { key: string; text: string };
type Feedback =
  | "none"
  | "saving"
  | "saved"
  | "published"
  | "unpublished"
  | "invalid"
  | "forbidden"
  | "conflict"
  | "uncertain";
type View = "edit" | "preview";
type TextField = Exclude<
  keyof GuideDocument,
  "difficulty" | "supplies" | "steps" | "pre_ride_checks"
>;
const previewLabels: Record<string, string> = {
  title: "Title",
  slug: "URL slug",
  summary: "Summary",
  introduction: "Introduction",
  difficulty: "Difficulty",
  compatibility_title: "Compatibility heading",
  compatibility_text: "Compatibility details",
  compatibility_example: "Compatibility example",
  compatibility_image_path: "Compatibility diagram",
  compatibility_image_alt: "Compatibility diagram alt text",
  compatibility_image_caption: "Compatibility diagram caption",
  help_text: "Help text",
  help_url: "Help URL",
  help_link_label: "Help link label",
  source_url: "Source URL",
  source_label: "Source label",
  supplies: "Supplies",
  steps: "Instructions",
  pre_ride_checks: "Final checks",
  document: "Guide content",
  version: "Saved version",
};
const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100)
    .replace(/-$/, "");

function previewDocument(document: GuideDocument) {
  return {
    title: document.title,
    difficulty: document.difficulty,
    introduction: document.introduction,
    compatibility_title: document.compatibility_title,
    compatibility_text: document.compatibility_text,
    compatibility_example: document.compatibility_example,
    compatibility_image_path: document.compatibility_image_path,
    compatibility_image_alt: document.compatibility_image_alt,
    compatibility_image_caption: document.compatibility_image_caption,
    help_text: document.help_text,
    help_url: document.help_url,
    help_link_label: document.help_link_label,
    source_url: document.source_url,
    source_label: document.source_label,
    supplies: document.supplies.map(({ key, name, quantity_note, compatibility_note }) => ({ key, name, quantity_note, compatibility_note })),
    steps: document.steps.map(({ key, title, body, image_path, image_alt, image_caption, reference_url, reference_label }) => ({ key, title, body, image_path, image_alt, image_caption, reference_url, reference_label })),
    pre_ride_checks: document.pre_ride_checks,
  };
}

function previewFieldLabel(path: string) {
  const row = /^(supplies|steps|pre_ride_checks)\.(\d+)(?:\.(.+))?$/.exec(path);
  if (row) {
    const index = Number(row[2]) + 1;
    if (row[1] === "pre_ride_checks") return `Final check ${index}`;
    const group = row[1] === "supplies" ? `Supply ${index}` : `Step ${index}`;
    const field = {
      kind: "kind",
      name: "name",
      quantity_note: "quantity note",
      compatibility_note: "compatibility note",
      title: "title",
      body: "instructions",
      image_path: "diagram",
      image_alt: "diagram alt text",
      image_caption: "diagram caption",
      reference_url: "reference URL",
      reference_label: "reference label",
    }[row[3] ?? ""];
    return field ? `${group} ${field}` : group;
  }
  return previewLabels[path] ?? "Guide content";
}

export function GuideForm({
  id,
  version: initialVersion,
  status,
  initial,
}: Props) {
  const router = useRouter();
  const [document, setDocument] = useState<
    Omit<GuideDocument, "pre_ride_checks">
  >(() => {
    const { pre_ride_checks, ...rest } = initial;
    void pre_ride_checks;
    return rest;
  });
  const [checks, setChecks] = useState<Check[]>(() =>
    initial.pre_ride_checks.map((text, i) => ({ key: `saved-${i}`, text })),
  );
  const [version, setVersion] = useState(initialVersion);
  const [savedStatus, setSavedStatus] = useState(status);
  const [baseline, setBaseline] = useState(() => comparable(initial));
  const [slugEdited, setSlugEdited] = useState(initialVersion > 0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Feedback>("none");
  const [view, setView] = useState<View>("edit");
  const [pending, setPending] = useState(false);
  const [uploadsPending, setUploadsPending] = useState<Set<string>>(() => new Set());
  const activeUploads = useRef(new Set<string>());
  const busy = useRef(false);
  const saveIntent = useRef<"draft" | "published">(status);
  const form = useRef<HTMLFormElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);
  const current = { ...document, pre_ride_checks: checks.map((c) => c.text) };
  const dirty = comparable(current) !== baseline;
  function setUploadPending(field: string, isPending: boolean) {
    if (isPending) activeUploads.current.add(field);
    else activeUploads.current.delete(field);
    setUploadsPending(new Set(activeUploads.current));
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useLayoutEffect(() => {
    const invalidField = form.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    if (invalidField) {
      invalidField.focus();
      return;
    }
    const group = ["supplies", "steps", "pre_ride_checks"].find(
      (key) => errors[key],
    );
    if (group) {
      const name = group === "pre_ride_checks" ? "checks" : group;
      const target = form.current?.querySelector<HTMLElement>(`[data-remove-group="${name}"]`)
        ?? form.current?.querySelector<HTMLElement>(`[data-add="${name}"]`);
      target?.focus();
      return;
    }
    if (errors.document || errors.version || errors.status) errorSummary.current?.focus();
  }, [errors]);
  function field(name: TextField, label: string, multiline = false) {
    const error = errors[name];
    const props = {
      id: name,
      name,
      value: document[name] ?? "",
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        const value = event.target.value;
        setDocument((d) => ({
          ...d,
          [name]: value,
          ...(name === "title" && !slugEdited ? { slug: slugify(value) } : {}),
        }));
        if (name === "slug") setSlugEdited(true);
      },
      "aria-invalid": !!error,
      "aria-describedby": error ? `${name}-error` : undefined,
      readOnly: name === "slug" && version > 0,
    };
    return (
      <div className="form-field">
        <label htmlFor={name}>{label}</label>
        {multiline ? <textarea {...props} rows={4} /> : <input {...props} />}
        {error && (
          <span id={`${name}-error`} className="field-error">
            {error}
          </span>
        )}
      </div>
    );
  }
  function rowField(
    path: string,
    label: string,
    value: string | null,
    update: (value: string) => void,
    multiline = false,
  ) {
    const error = errors[path];
    const props = {
      id: path,
      name: path,
      value: value ?? "",
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => update(event.target.value),
      "aria-invalid": !!error,
      "aria-describedby": error ? `${path}-error` : undefined,
    };
    return (
      <div className="form-field">
        <label htmlFor={path}>{label}</label>
        {multiline ? <textarea {...props} rows={4} /> : <input {...props} />}
        {error && (
          <span id={`${path}-error`} className="field-error">
            {error}
          </span>
        )}
      </div>
    );
  }
  function controls(
    label: string,
    key: string,
    group: string,
    index: number,
    length: number,
    move: (direction: number) => void,
    remove: () => void,
  ) {
    const errorKey = group === "checks" ? "pre_ride_checks" : group;
    const errorId = group === "checks" ? "checks-error" : `${group}-error`;
    return (
      <div className="row-controls">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => {
            move(-1);
            requestAnimationFrame(() =>
              form.current
                ?.querySelector<HTMLElement>(`[data-row="${key}"] input`)
                ?.focus(),
            );
          }}
          aria-label={`Move ${label} up`}
        >
          Move up
        </button>
        <button
          type="button"
          disabled={index === length - 1}
          onClick={() => {
            move(1);
            requestAnimationFrame(() =>
              form.current
                ?.querySelector<HTMLElement>(`[data-row="${key}"] input`)
                ?.focus(),
            );
          }}
          aria-label={`Move ${label} down`}
        >
          Move down
        </button>
        <button
          type="button"
          onClick={() => {
            remove();
            requestAnimationFrame(() =>
              form.current
                ?.querySelector<HTMLElement>(`[data-add="${group}"]`)
                ?.focus(),
            );
          }}
          data-remove-group={group}
          aria-describedby={errors[errorKey] ? errorId : undefined}
          aria-label={`Remove ${label}`}
        >
          Remove
        </button>
      </div>
    );
  }
  function move<T>(items: T[], index: number, direction: number): T[] {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + direction, 0, item);
    return next;
  }
  function focusError(found: Record<string, string>) {
    setView("edit");
    setErrors(found);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current || activeUploads.current.size) return;
    const targetStatus = saveIntent.current;
    const parsed = parseGuideDocument(current, targetStatus);
    if (parsed.kind === "invalid") {
      focusError(parsed.errors);
      setFeedback("invalid");
      return;
    }
    busy.current = true;
    setPending(true);
    setErrors({});
    setFeedback("saving");
    const data = new FormData();
    data.set("id", id);
    data.set("version", String(version));
    data.set("status", targetStatus);
    data.set("document", JSON.stringify(current));
    try {
      const result = await saveGuide(data);
      if (result.kind === "saved") {
        setVersion(result.version);
        setSavedStatus(result.status);
        setBaseline(comparable(current));
        setFeedback(result.status === "published" ? "published" : "saved");
        if (version === 0) router.replace(`/admin/guides/${id}/edit`);
      } else if (result.kind === "invalid") {
        focusError(result.errors);
        setFeedback("invalid");
      } else if (result.kind === "forbidden") {
        setFeedback("forbidden");
      } else if (result.kind === "conflict") {
        setFeedback("conflict");
      } else {
        setFeedback("uncertain");
      }
    } catch {
      setFeedback("uncertain");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function unpublish() {
    if (busy.current || activeUploads.current.size || !window.confirm("Unpublish this guide? Public visitors will no longer be able to view it.")) return;
    busy.current = true;
    setPending(true);
    setErrors({});
    setFeedback("saving");
    const data = new FormData();
    data.set("id", id);
    data.set("version", String(version));
    data.set("slug", current.slug);
    try {
      const result = await unpublishGuide(data);
      if (result.kind === "saved") {
        setVersion(result.version);
        setSavedStatus("draft");
        setFeedback("unpublished");
      } else if (result.kind === "invalid") {
        focusError(result.errors);
        setFeedback("invalid");
      } else if (result.kind === "forbidden") {
        setFeedback("forbidden");
      } else if (result.kind === "conflict") {
        setFeedback("conflict");
      } else {
        setFeedback("uncertain");
      }
    } catch {
      setFeedback("uncertain");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  const feedbackText: Record<Feedback, string> = {
    none: "",
    saving: "Saving…",
    saved: "Draft saved.",
    published: "Guide published. The public guide now shows these saved changes.",
    unpublished: "Guide unpublished. Your unsaved form changes are still here.",
    invalid: "Check the fields below.",
    forbidden: "Your editor session is no longer available. Your changes are still here.",
    conflict: "This guide changed or a previous save may have completed. Your changes are still here.",
    uncertain: "The save could not be confirmed. Your changes are still here.",
  };
  const summaryErrors = Object.entries(errors).filter(([key]) =>
    ["document", "version", "status"].includes(key),
  );
  return (
    <section className="editor-page authoring">
      <div className="editor-toolbar">
        <h1>{initialVersion ? "Edit guide" : "New guide"}</h1>
        <div className="editor-toolbar-actions">
          <span>
          {pending || uploadsPending.size > 0
            ? pending ? "Saving…" : "Uploading image…"
              : dirty
                ? "Unsaved changes"
                : version
                  ? "Saved"
                  : "New draft"}
          </span>
          <SignOut />
        </div>
      </div>
      <div className="editor-view-switch" role="group" aria-label="Guide form view">
        <button type="button" aria-pressed={view === "edit"} onClick={() => setView("edit")}>Edit</button>
        <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>Preview</button>
      </div>
      {view === "preview" && <div className="guide-preview">
          <p className="form-message" role="status">{savedStatus === "published" ? "Private preview of your unsaved changes. The current published version remains visible to public visitors until you publish changes." : "Private draft preview. Only published guides are visible to public visitors."}</p>
          {(() => {
            const prepared = parseGuideDocument(current, "published");
            return prepared.kind === "invalid" && <div className="preview-issues" role="status" aria-label="Preview validation feedback">
              <h2>Some content needs attention before it can be published</h2>
              <ul>{Object.entries(prepared.errors).map(([fieldName, message]) => <li key={fieldName}>{previewFieldLabel(fieldName)}: {message}</li>)}</ul>
            </div>;
          })()}
          <GuidePresentation guide={previewDocument(current)} />
      </div>}
      <form ref={form} onSubmit={submit} noValidate data-guide-id={id} hidden={view !== "edit"}>
        <fieldset disabled={pending || uploadsPending.size > 0}>
          <p className="form-intro">
            {savedStatus === "published" ? "The public guide stays on its current saved version while you edit. Publish changes replaces it after validation." : "Save a draft as you work. Publishing requires a complete guide."}
          </p>
          {feedback !== "none" && (
            <p role="status" className="form-message">
              {feedbackText[feedback]}{" "}
              {feedback === "forbidden" ? (
                <a href="/login" target="_blank" rel="noreferrer">
                  Sign in again in another tab
                </a>
              ) : (feedback === "conflict" || feedback === "uncertain") && (
                <a
                  href={`/admin/guides/${id}/edit`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open saved guide
                </a>
              )}
            </p>
          )}
          {summaryErrors.length > 0 && (
            <div
              id="form-error-summary"
              ref={errorSummary}
              className="field-error"
              role="alert"
              aria-label="Form errors"
              tabIndex={-1}
            >
              <h2>Review this error</h2>
              {summaryErrors.map(([key, value]) => (
                <p key={key} id={`form-error-${key}`}>{value}</p>
              ))}
            </div>
          )}
          <section>
            <h2>Overview</h2>
            {field("title", "Title")}
            {field("slug", "URL slug")}
            {version > 0 && (
              <p>The URL slug cannot be changed after the first save.</p>
            )}
            {field("summary", "Summary", true)}
            {field("introduction", "Introduction", true)}
            <div className="form-field">
              <label htmlFor="difficulty">Difficulty</label>
              <select
                id="difficulty"
                value={document.difficulty}
                onChange={(e) => {
                  const value = e.target.value;
                  if (
                    value === "beginner" ||
                    value === "intermediate" ||
                    value === "advanced"
                  )
                    setDocument((d) => ({ ...d, difficulty: value }));
                }}
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
          </section>
          <section>
            <h2>Supplies</h2>
            {document.supplies.map((s, i) => (
              <div className="author-row" key={s.key} data-row={s.key}>
                <h3>Supply {i + 1}</h3>
                <div className="form-field">
                  <label htmlFor={`supplies.${i}.kind`}>Kind</label>
                  <select
                    id={`supplies.${i}.kind`}
                    value={s.kind}
                    onChange={(e) => {
                      const kind = e.target.value;
                      if (kind === "tool" || kind === "part")
                        setDocument((d) => ({
                          ...d,
                          supplies: d.supplies.map((v, j) =>
                            i === j ? { ...v, kind } : v,
                          ),
                        }));
                    }}
                  >
                    <option value="tool">Tool</option>
                    <option value="part">Part</option>
                  </select>
                </div>
                {(
                  [
                    ["name", "Name"],
                    ["quantity_note", "Quantity note"],
                    ["compatibility_note", "Compatibility note"],
                  ] as const
                ).map(([key, label]) => (
                  <Fragment key={key}>
                    {rowField(`supplies.${i}.${key}`, label, s[key], (value) =>
                      setDocument((d) => ({
                        ...d,
                        supplies: d.supplies.map((v, j) =>
                          i === j ? { ...v, [key]: value } : v,
                        ),
                      })),
                    )}
                  </Fragment>
                ))}
                {controls(
                  `supply ${i + 1}`,
                  s.key,
                  "supplies",
                  i,
                  document.supplies.length,
                  (direction) =>
                    setDocument((d) => ({
                      ...d,
                      supplies: move(d.supplies, i, direction),
                    })),
                  () =>
                    setDocument((d) => ({
                      ...d,
                      supplies: d.supplies.filter((_, j) => i !== j),
                    })),
                )}
              </div>
            ))}
            <button
              data-add="supplies"
              aria-describedby={errors.supplies ? "supplies-error" : undefined}
              type="button"
              onClick={() =>
                setDocument((d) => ({
                  ...d,
                  supplies: [
                    ...d.supplies,
                    {
                      key: crypto.randomUUID(),
                      kind: "tool",
                      name: "",
                      quantity_note: null,
                      compatibility_note: null,
                    },
                  ],
                }))
              }
            >
              Add supply
            </button>
            {errors.supplies && <span id="supplies-error" className="field-error">{errors.supplies}</span>}
          </section>
          <section>
            <h2>Compatibility</h2>
            {field("compatibility_title", "Compatibility heading")}
            {field("compatibility_text", "Compatibility details", true)}
            {field("compatibility_example", "Example", true)}
            <ImageField
              guideId={id}
              pathField="compatibility_image_path"
              altField="compatibility_image_alt"
              captionField="compatibility_image_caption"
              value={{
                path: document.compatibility_image_path,
                alt: document.compatibility_image_alt,
                caption: document.compatibility_image_caption,
              }}
              errors={errors}
              disabled={pending || uploadsPending.size > 0}
              onPendingChange={(isPending) => setUploadPending("compatibility_image_path", isPending)}
              onChange={(image) => setDocument((d) => ({
                ...d,
                compatibility_image_path: image.path,
                compatibility_image_alt: image.alt,
                compatibility_image_caption: image.caption,
              }))}
            />
          </section>
          <section>
            <h2>Instructions</h2>
            {document.steps.map((s, i) => (
              <div className="author-row" key={s.key} data-row={s.key}>
                <h3>Step {i + 1}</h3>
                {(
                  [
                    ["title", "Title"],
                    ["body", "Instructions"],
                    ["reference_url", "Reference URL"],
                    ["reference_label", "Reference label"],
                  ] as const
                ).map(([key, label]) => (
                  <Fragment key={key}>
                    {rowField(
                      `steps.${i}.${key}`,
                      label,
                      s[key],
                      (value) =>
                        setDocument((d) => ({
                          ...d,
                          steps: d.steps.map((v, j) =>
                            i === j ? { ...v, [key]: value } : v,
                          ),
                        })),
                      key === "body",
                    )}
                  </Fragment>
                ))}
                <ImageField
                  guideId={id}
                  pathField={`steps.${i}.image_path`}
                  altField={`steps.${i}.image_alt`}
                  captionField={`steps.${i}.image_caption`}
                  value={{ path: s.image_path, alt: s.image_alt, caption: s.image_caption }}
                  errors={errors}
                  disabled={pending || uploadsPending.size > 0}
                  onPendingChange={(isPending) => setUploadPending(s.key, isPending)}
                  onChange={(image) => setDocument((d) => ({
                    ...d,
                    steps: d.steps.map((step) => step.key === s.key ? {
                      ...step,
                      image_path: image.path,
                      image_alt: image.alt,
                      image_caption: image.caption,
                    } : step),
                  }))}
                />
                {controls(
                  `step ${i + 1}`,
                  s.key,
                  "steps",
                  i,
                  document.steps.length,
                  (direction) =>
                    setDocument((d) => ({
                      ...d,
                      steps: move(d.steps, i, direction),
                    })),
                  () =>
                    setDocument((d) => ({
                      ...d,
                      steps: d.steps.filter((_, j) => i !== j),
                    })),
                )}
              </div>
            ))}
            <button
              data-add="steps"
              aria-describedby={errors.steps ? "steps-error" : undefined}
              type="button"
              onClick={() =>
                setDocument((d) => ({
                  ...d,
                  steps: [
                    ...d.steps,
                    {
                      key: crypto.randomUUID(),
                      title: "",
                      body: "",
                      image_path: null,
                      image_alt: null,
                      image_caption: null,
                      reference_url: null,
                      reference_label: null,
                    },
                  ],
                }))
              }
            >
              Add step
            </button>
            {errors.steps && <span id="steps-error" className="field-error">{errors.steps}</span>}
          </section>
          <section>
            <h2>Final checks</h2>
            {checks.map((check, i) => (
              <div className="author-row" key={check.key} data-row={check.key}>
                {rowField(
                  `pre_ride_checks.${i}`,
                  `Check ${i + 1}`,
                  check.text,
                  (text) =>
                    setChecks((rows) =>
                      rows.map((v, j) => (i === j ? { ...v, text } : v)),
                    ),
                )}
                {controls(
                  `check ${i + 1}`,
                  check.key,
                  "checks",
                  i,
                  checks.length,
                  (direction) => setChecks((rows) => move(rows, i, direction)),
                  () => setChecks((rows) => rows.filter((_, j) => i !== j)),
                )}
              </div>
            ))}
            <button
              data-add="checks"
              aria-describedby={errors.pre_ride_checks ? "checks-error" : undefined}
              type="button"
              onClick={() =>
                setChecks((rows) => [
                  ...rows,
                  { key: crypto.randomUUID(), text: "" },
                ])
              }
            >
              Add check
            </button>
            {errors.pre_ride_checks && <span id="checks-error" className="field-error">{errors.pre_ride_checks}</span>}
          </section>
          <section>
            <h2>Help and sources</h2>
            {field("help_text", "Help text", true)}
            {field("help_url", "Help URL")}
            {field("help_link_label", "Help link label")}
            {field("source_url", "Source URL")}
            {field("source_label", "Source label")}
          </section>
          <div className="form-actions">
            {savedStatus === "draft" && (
              <button className="button" type="submit" onClick={() => { saveIntent.current = "draft"; }}>
                Save draft
              </button>
            )}
            <button className="button" type="submit" onClick={() => { saveIntent.current = "published"; }}>
              {savedStatus === "published" ? "Publish changes" : "Publish"}
            </button>
            {savedStatus === "published" && <button type="button" onClick={unpublish}>Unpublish</button>}
            <button
              type="button"
              onClick={() => {
                if (!dirty || window.confirm("Discard your unsaved changes?"))
                  router.push("/admin/guides");
              }}
            >
              Cancel
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
