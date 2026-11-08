import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { sql } from "./support.mjs";
import { processUploadedImage } from "../src/lib/media/image.ts";
import { IMAGE_INPUT_SIZE_MESSAGE, MAX_IMAGE_INPUT_BYTES } from "../src/lib/media/limits.ts";

const url = process.env.SUPABASE_URL;
const editorId = randomUUID();
const ordinaryId = randomUUID();
const firstGuideId = randomUUID();
const secondGuideId = randomUUID();
const firstObject = `${firstGuideId}/${randomUUID()}.webp`;
const secondObject = `${secondGuideId}/${randomUUID()}.webp`;
const missingObjectPath = `/guide-media/${secondGuideId}/${randomUUID()}.webp`;
const email = `media-${editorId}@example.test`;
const ordinaryEmail = `media-${ordinaryId}@example.test`;
const password = `Test-${randomUUID()}!`;
const admin = createClient(url, process.env.TEST_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const editor = createClient(url, process.env.TEST_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const ordinary = createClient(url, process.env.TEST_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const anonymous = createClient(url, process.env.TEST_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: "white" } }).webp().toBuffer();
const replacementImage = await sharp({ create: { width: 2, height: 2, channels: 3, background: "red" } }).webp().toBuffer();
const extraObjects = new Set();
const createdUsers = new Set();

function document(slug, imagePath = null) {
  return {
    slug, title: "Media fixture", summary: "A fixture", introduction: "A fixture guide.", difficulty: "beginner",
    compatibility_image_path: null, compatibility_image_alt: null,
    supplies: [{ key: "supply", kind: "tool", name: "Tool" }],
    steps: [{ key: "step", title: "Step", body: "Do the repair.", image_path: imagePath, image_alt: imagePath ? "A repair detail" : null }],
    pre_ride_checks: ["Check the repair."],
  };
}

async function createDraft(id, slug) {
  const result = await editor.rpc("save_guide", { guide_id: id, expected_version: 0, document: document(slug), result_status: "draft" });
  assert.equal(result.data?.kind, "saved");
}

after(async () => {
  const errors = [];
  try {
    const { error } = await admin.storage.from("guide-media").remove([firstObject, secondObject, ...extraObjects]);
    if (error) errors.push(error);
  } catch (error) {
    errors.push(error);
  }
  try {
    sql(`delete from public.guides where id in ('${firstGuideId}','${secondGuideId}');`);
  } catch (error) {
    errors.push(error);
  }
  for (const id of createdUsers) {
    try {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) errors.push(error);
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, "Media boundary fixture cleanup failed.");
});

async function assertDeniedStorage(role, client, existingName, originalBytes) {
  const read = await client.storage.from("guide-media").download(existingName);
  assert.ok(read.error || !read.data, `${role} cannot read private media bytes`);

  const insertedName = `${secondGuideId}/${randomUUID()}.webp`;
  extraObjects.add(insertedName);
  await client.storage.from("guide-media").upload(insertedName, replacementImage, { contentType: "image/webp", upsert: false });
  const inserted = await admin.storage.from("guide-media").download(insertedName);
  assert.ok(inserted.error || !inserted.data, `${role} cannot create private objects`);

  await client.storage.from("guide-media").upload(existingName, replacementImage, { contentType: "image/webp", upsert: true });
  const afterOverwrite = await admin.storage.from("guide-media").download(existingName);
  assert.ifError(afterOverwrite.error);
  assert.deepEqual(Buffer.from(await afterOverwrite.data.arrayBuffer()), originalBytes, `${role} cannot overwrite an existing object`);

  await client.storage.from("guide-media").remove([existingName]);
  const afterDelete = await admin.storage.from("guide-media").download(existingName);
  assert.ifError(afterDelete.error);
  assert.deepEqual(Buffer.from(await afterDelete.data.arrayBuffer()), originalBytes, `${role} cannot delete an existing object`);

  const [parent, filename] = existingName.split("/");
  const listed = await client.storage.from("guide-media").list(parent);
  assert.ok(listed.error || !listed.data?.some(item => item.name === filename), `${role} cannot list private object names`);
  const signed = await client.storage.from("guide-media").createSignedUrl(existingName, 60);
  assert.ok(signed.error || !signed.data?.signedUrl, `${role} cannot mint a signed URL`);
}

test("private uploads deny client Storage access and guide saves require owned existing objects", async () => {
  const provision = await admin.auth.admin.createUser({ id: editorId, email, password, email_confirm: true, user_metadata: { role: "editor", editor: true } });
  assert.ifError(provision.error);
  createdUsers.add(editorId);
  const ordinaryProvision = await admin.auth.admin.createUser({ id: ordinaryId, email: ordinaryEmail, password, email_confirm: true, user_metadata: { role: "editor", editor: true } });
  assert.ifError(ordinaryProvision.error);
  createdUsers.add(ordinaryId);
  sql(`insert into private.guide_editors (user_id) values ('${editorId}');`);
  const signedIn = await editor.auth.signInWithPassword({ email, password });
  assert.ifError(signedIn.error);
  const ordinarySignIn = await ordinary.auth.signInWithPassword({ email: ordinaryEmail, password });
  assert.ifError(ordinarySignIn.error);
  await createDraft(firstGuideId, `media-${firstGuideId}`);
  await createDraft(secondGuideId, `media-${secondGuideId}`);

  for (const [objectName, guideId] of [[firstObject, firstGuideId], [secondObject, secondGuideId]]) {
    const uploaded = await admin.storage.from("guide-media").upload(objectName, image, { contentType: "image/webp", upsert: false });
    assert.ifError(uploaded.error);
    assert.equal(objectName.startsWith(`${guideId}/`), true);
  }
  const firstPath = `/guide-media/${firstObject}`;
  const secondPath = `/guide-media/${secondObject}`;
  const stillPrivate = await admin.storage.from("guide-media").download(firstObject);
  assert.equal(stillPrivate.error, null);
  assert.ok(stillPrivate.data);
  const originalBytes = Buffer.from(await stillPrivate.data.arrayBuffer());
  for (const [role, client] of [["active editor", editor], ["ordinary authenticated", ordinary], ["anonymous", anonymous]])
    await assertDeniedStorage(role, client, firstObject, originalBytes);

  const foreignReference = await editor.rpc("save_guide", {
    guide_id: secondGuideId, expected_version: 1,
    document: { ...document(`media-${secondGuideId}`, firstPath), compatibility_image_path: firstPath, compatibility_image_alt: "A repair detail" },
    result_status: "draft",
  });
  assert.equal(foreignReference.data?.kind, "invalid");
  assert.ok(foreignReference.data?.errors?.compatibility_image_path);
  assert.ok(foreignReference.data?.errors?.["steps.0.image_path"]);
  const absentReference = await editor.rpc("save_guide", {
    guide_id: secondGuideId, expected_version: 1,
    document: document(`media-${secondGuideId}`, missingObjectPath), result_status: "draft",
  });
  assert.equal(absentReference.data?.kind, "invalid");
  assert.ok(absentReference.data?.errors?.["steps.0.image_path"]);
  assert.equal(sql(`select version from public.guides where id='${secondGuideId}'`), "1");
  assert.equal(sql(`select count(*) from public.guide_steps where guide_id='${secondGuideId}'`), "1");
  assert.equal(sql(`select coalesce(image_path, '') from public.guide_steps where guide_id='${secondGuideId}'`), "");
  assert.equal(sql("select has_function_privilege('authenticated', 'private.save_guide(uuid, integer, jsonb, text)', 'EXECUTE')"), "f");
  const saved = await editor.rpc("save_guide", {
    guide_id: secondGuideId, expected_version: 1,
    document: document(`media-${secondGuideId}`, secondPath), result_status: "draft",
  });
  assert.equal(saved.data?.kind, "saved");
  assert.equal(sql(`select image_path from public.guide_steps where guide_id='${secondGuideId}'`), secondPath);

  sql(`update private.guide_editors set enabled=false where user_id='${editorId}';`);
  await assertDeniedStorage("revoked editor", editor, firstObject, originalBytes);
});

test("image decoding enforces byte, format, malformed-data, and strict JPEG limits", async () => {
  const jpeg = await sharp({ create: { width: 64, height: 64, channels: 3, background: "red" } }).jpeg({ quality: 80 }).toBuffer();
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "white" } }).png().toBuffer();
  const webp = await sharp({ create: { width: 4, height: 4, channels: 3, background: "white" } }).webp().toBuffer();
  for (const [type, bytes] of [["image/jpeg", jpeg], ["image/png", png], ["image/webp", webp]]) {
    const result = await processUploadedImage(new File([bytes], "valid", { type }));
    assert.equal(result.kind, "valid", `${type} input is accepted`);
    assert.equal((await sharp(result.bytes).metadata()).format, "webp");
  }

  const tooLarge = await processUploadedImage({ type: "image/webp", size: MAX_IMAGE_INPUT_BYTES + 1, arrayBuffer: async () => { throw new Error("oversized bytes should not be read"); } });
  assert.deepEqual(tooLarge, { kind: "invalid", message: IMAGE_INPUT_SIZE_MESSAGE });
  for (const [type, bytes] of [
    ["image/jpeg", png],
    ["image/svg+xml", Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>")],
    ["image/png", Buffer.from("<html>not an image</html>")],
    ["image/png", Buffer.from([1, 2, 3, 4, 5])],
  ]) {
    const result = await processUploadedImage(new File([bytes], "invalid", { type }));
    assert.equal(result.kind, "invalid", `${type} with mismatched or malformed content is rejected`);
  }

  const startOfScan = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const scanStart = startOfScan + 2 + jpeg.readUInt16BE(startOfScan + 2);
  const corruptJpeg = Buffer.concat([jpeg.subarray(0, scanStart), Buffer.from([1, 2, 3, 4, 5]), jpeg.subarray(scanStart)]);
  assert.equal((await processUploadedImage(new File([corruptJpeg], "corrupt.jpg", { type: "image/jpeg" }))).kind, "invalid");
});

test("image decoder accepts exactly twenty megapixels and rejects larger images", async () => {
  const atLimit = await sharp({ create: { width: 5000, height: 4000, channels: 3, background: "white" } }).png().toBuffer();
  const accepted = await processUploadedImage(new File([atLimit], "limit.png", { type: "image/png" }));
  assert.equal(accepted.kind, "valid");

  const overLimit = await sharp({ create: { width: 5000, height: 4001, channels: 3, background: "white" } }).png().toBuffer();
  assert.equal((await processUploadedImage(new File([overLimit], "over-limit.png", { type: "image/png" }))).kind, "invalid");
});
