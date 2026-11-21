import { test } from "node:test";
import assert from "node:assert/strict";
import { isGuideMediaPath, parseGuideDocument, type GuideDocument } from "../src/lib/guides/content";
import { comparable } from "../src/app/admin/guides/form-comparison";

const complete: GuideDocument = { slug: "fix-bike", title: "Fix a bike", summary: "Summary", introduction: "Introduction", difficulty: "beginner", compatibility_title: null, compatibility_text: null, compatibility_example: null, compatibility_image_path: null, compatibility_image_alt: null, compatibility_image_caption: null, help_text: null, help_url: null, help_link_label: null, source_url: null, source_label: null, supplies: [{ key: "s", kind: "tool", name: "Tool", quantity_note: null, compatibility_note: null }], steps: [{ key: "t", title: "Step", body: "Body", image_path: null, image_alt: null, image_caption: null, reference_url: null, reference_label: null }], pre_ride_checks: ["Check"] };
test("dirty comparison ignores object key order but preserves content and row order", () => {
  const first = { ...complete, help_text: null };
  const reordered = Object.fromEntries(Object.entries(first).reverse()) as GuideDocument;
  assert.equal(comparable(first), comparable(reordered));
  const reorderedRows = { ...first, supplies: [...first.supplies, { ...first.supplies[0], key: "second" }] };
  assert.notEqual(comparable(reorderedRows), comparable({ ...reorderedRows, supplies: reorderedRows.supplies.reverse() }));
  assert.notEqual(comparable(first), comparable({ ...first, summary: "Changed" }));
  assert.equal(comparable(first), comparable({ ...first, help_text: "" }));
});
test("document parser keeps partial draft text and normalizes blank optional values", () => {
  const result = parseGuideDocument({ ...complete, summary: "", introduction: "", help_text: "\u00a0", supplies: [{ key: "s", kind: "tool", name: "" }], steps: [], pre_ride_checks: [""] }, "draft");
  assert.equal(result.kind, "valid");
  if (result.kind === "valid") { assert.equal(result.document.help_text, null); assert.equal(result.document.supplies[0].name, ""); }
});
test("publication and optional pairs produce field errors", () => {
  const result = parseGuideDocument({ ...complete, introduction: "\ufeff", help_url: "https://example.com", supplies: [] }, "published");
  assert.equal(result.kind, "invalid");
  if (result.kind === "invalid") assert.deepEqual(Object.keys(result.errors).sort(), ["help_link_label", "introduction", "supplies"]);
});
test("limits, duplicate row keys and malformed images are rejected", () => {
  const result = parseGuideDocument({ ...complete, steps: [{ key: "x", title: "A", body: "x".repeat(10001), image_path: "/images/guides/a.svg" }, { key: "x", title: "B", body: "B" }] }, "draft");
  assert.equal(result.kind, "invalid");
  if (result.kind === "invalid") for (const field of ["steps", "steps.0.body", "steps.0.image_alt"]) assert.ok(result.errors[field]);
});

test("canonical media paths are accepted but noncanonical paths are rejected", () => {
  const path = "/guide-media/019a1111-2222-7333-8444-555555555555/019a6666-7777-7888-8999-aaaaaaaaaaaa.webp";
  assert.equal(isGuideMediaPath(path), true);
  assert.equal(isGuideMediaPath(path.replace(".webp", ".png")), false);
  assert.equal(parseGuideDocument({ ...complete, compatibility_image_path: path, compatibility_image_alt: "Valve types" }, "draft").kind, "valid");
});

test("image uploads reject MIME mismatches, malformed rasters, oversized files and warning-level JPEG corruption", async () => {
  const sharp = (await import("sharp")).default;
  const { processUploadedImage } = await import("../src/lib/media/image");
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "white" } }).png().toBuffer();
  const valid = await processUploadedImage(new Blob([png], { type: "image/png" }));
  assert.equal(valid.kind, "valid");
  if (valid.kind === "valid") assert.equal((await sharp(valid.bytes).metadata()).format, "webp");
  assert.equal((await processUploadedImage(new Blob([png], { type: "image/jpeg" }))).kind, "invalid");
  assert.equal((await processUploadedImage(new Blob(["<svg></svg>"], { type: "image/png" }))).kind, "invalid");
  assert.equal((await processUploadedImage(new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: "image/png" }))).kind, "invalid");
  const tooManyPixels = await sharp({ create: { width: 4500, height: 4500, channels: 3, background: "white" } }).png().toBuffer();
  assert.equal((await processUploadedImage(new Blob([tooManyPixels], { type: "image/png" }))).kind, "invalid");

  const jpeg = await sharp({ create: { width: 64, height: 64, channels: 3, background: "red" } }).jpeg({ quality: 80 }).toBuffer();
  const startOfScan = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const scanDataStart = startOfScan + 2 + jpeg.readUInt16BE(startOfScan + 2);
  const malformed = Buffer.concat([jpeg.subarray(0, scanDataStart), Buffer.from([1, 2, 3, 4, 5]), jpeg.subarray(scanDataStart)]);
  assert.equal((await processUploadedImage(new Blob([malformed], { type: "image/jpeg" }))).kind, "invalid");
});

test("write outcomes never infer success from malformed responses", async () => {
  const { parseWriteOutcome } = await import("../src/lib/guides/outcome");
  for (const value of [null, {}, { kind: "saved", id: "wrong", version: 1, status: "draft" }, { kind: "saved", id: "id", version: 0, status: "draft" }, { kind: "invalid", errors: {} }]) assert.equal(parseWriteOutcome(value, "id", 1, "published").kind, "uncertain");
  assert.deepEqual(parseWriteOutcome({ kind: "saved", id: "id", version: 2, status: "published" }, "id", 1, "published"), { kind: "saved", id: "id", version: 2, status: "published" });
  assert.deepEqual(parseWriteOutcome({ kind: "conflict", id: "id" }, "id", 1, "published"), { kind: "conflict", id: "id" });
});

test("provider media paths must be canonical WebP object paths", async () => {
  const { isProviderMediaPath } = await import("../src/lib/media/storage");
  const path = "/provider-media/019a1111-2222-7333-8444-555555555555/019a6666-7777-7888-8999-aaaaaaaaaaaa.webp";
  assert.equal(isProviderMediaPath(path), true);
  for (const invalid of [path.toUpperCase(), path.replace(".webp", ".png"), `${path}/extra`, path.replace("provider-media", "guide-media")])
    assert.equal(isProviderMediaPath(invalid), false);
});
