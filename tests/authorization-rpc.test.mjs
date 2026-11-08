import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { sql } from "./support.mjs";
import { getPublishedGuide } from "../src/lib/guides/queries.ts";

const url = process.env.SUPABASE_URL;
const makeClient = key => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = makeClient(process.env.TEST_SERVICE_KEY);
const anon = makeClient(process.env.TEST_PUBLIC_KEY);
const guideId = randomUUID();
const legacyId = randomUUID();
const forgedId = randomUUID();
const unicodeId = randomUUID();
const createRaceId = randomUUID();
const transitionRaceId = randomUUID();
const directInsertId = randomUUID();
const suffix = guideId.replaceAll("-", "");
const users = [randomUUID(), randomUUID(), randomUUID()];
const email = userId => `ed09-${userId}@example.test`;
const password = `Test-${randomUUID()}!`;
const doc = {
  slug: `ed09-auth-${suffix}`,
  title: "Permission fixture",
  summary: "A complete fixture.",
  introduction: "Complete published content.",
  difficulty: "beginner",
  supplies: [{ key: "supply", kind: "tool", name: "Wrench" }],
  steps: [{ key: "step", title: "Prepare", body: "Place the bike securely." }],
  pre_ride_checks: ["Confirm the repair."],
};

function graph() {
  return sql(`select jsonb_build_object(
    'guide', to_jsonb(g),
    'supplies', coalesce((select jsonb_agg(s order by position) from public.guide_supplies s where s.guide_id=g.id), '[]'::jsonb),
    'steps', coalesce((select jsonb_agg(s order by position) from public.guide_steps s where s.guide_id=g.id), '[]'::jsonb)
  )::text from public.guides g where g.id='${guideId}'`);
}

async function signIn(client, address) {
  const result = await client.auth.signInWithPassword({ email: address, password });
  assert.ifError(result.error);
}

test("valid guide writes require current membership and never allow direct table writes", async () => {
  let testError;
  try {
    for (const [index, userId] of users.entries()) {
      const created = await admin.auth.admin.createUser({
        id: userId,
        email: email(userId),
        password,
        email_confirm: true,
        user_metadata: { role: "editor", editor: true },
      });
      assert.ifError(created.error);
      if (index !== 1) sql(`insert into private.guide_editors(user_id) values ('${userId}')`);
    }

    const active = makeClient(process.env.TEST_PUBLIC_KEY);
    const ordinary = makeClient(process.env.TEST_PUBLIC_KEY);
    const revoked = makeClient(process.env.TEST_PUBLIC_KEY);
    await signIn(active, email(users[0]));
    await signIn(ordinary, email(users[1]));
    await signIn(revoked, email(users[2]));

    const created = await active.rpc("save_guide", {
      guide_id: guideId,
      expected_version: 0,
      document: doc,
      result_status: "published",
    });
    assert.ifError(created.error);
    assert.equal(created.data.kind, "saved");
    const before = graph();
    assert.ok(before);

    const malformedBody = await fetch(`${url}/rest/v1/rpc/save_guide`, {
      method: "POST",
      headers: {
        apikey: process.env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${(await active.auth.getSession()).data.session.access_token}`,
        "Content-Type": "application/json",
      },
      body: "{\"guide_id\":",
    });
    assert.equal(malformedBody.status, 400, "malformed JSON is rejected at the RPC boundary");
    assert.equal(graph(), before, "malformed JSON left the complete graph unchanged");

    const invalidDocuments = [
      [{ ...doc, title: "" }, "title"],
      [{ ...doc, title: "T".repeat(81) }, "title"],
      [{ ...doc, title: 3 }, "title"],
      [{ ...doc, summary: "" }, "summary"],
      [{ ...doc, summary: "S".repeat(281) }, "summary"],
      [{ ...doc, introduction: " " }, "introduction"],
      [{ ...doc, difficulty: "expert" }, "difficulty"],
      [{ ...doc, supplies: "not an array" }, "supplies"],
      [{ ...doc, supplies: [] }, "supplies"],
      [{ ...doc, supplies: [{ ...doc.supplies[0], name: " " }] }, "supplies.0.name"],
      [{ ...doc, supplies: Array.from({ length: 31 }, (_, i) => ({ key: String(i), kind: "tool", name: "Tool" })) }, "supplies"],
      [{ ...doc, supplies: [{ key: "same", kind: "tool", name: "One" }, { key: "same", kind: "part", name: "Two" }] }, "supplies"],
      [{ ...doc, steps: [] }, "steps"],
      [{ ...doc, steps: [{ ...doc.steps[0], body: "x".repeat(10001) }] }, "steps.0.body"],
      [{ ...doc, steps: Array.from({ length: 31 }, (_, i) => ({ key: String(i), title: "Step", body: "Body" })) }, "steps"],
      [{ ...doc, steps: [{ ...doc.steps[0], key: "same" }, { ...doc.steps[0], key: "same" }] }, "steps"],
      [{ ...doc, pre_ride_checks: [] }, "pre_ride_checks"],
      [{ ...doc, pre_ride_checks: Array.from({ length: 21 }, () => "Check") }, "pre_ride_checks"],
      [{ ...doc, pre_ride_checks: [" "] }, "pre_ride_checks.0"],
      [{ ...doc, help_url: "https://example.test" }, "help_link_label"],
      [{ ...doc, source_label: "Source" }, "source_url"],
      [{ ...doc, steps: [{ ...doc.steps[0], reference_label: "Reference" }] }, "steps.0.reference_url"],
      [{ ...doc, compatibility_image_alt: "Alt" }, "compatibility_image_path"],
      [{ ...doc, compatibility_text: "x".repeat(525000) }, "document"],
      [{ ...doc, compatibility_text: "é".repeat(270000) }, "document"],
    ];
    for (const [invalidDocument, field] of invalidDocuments) {
      const result = await active.rpc("save_guide", {
        guide_id: guideId,
        expected_version: 1,
        document: invalidDocument,
        result_status: "published",
      });
      assert.ifError(result.error);
      assert.equal(result.data.kind, "invalid", field);
      assert.ok(Object.hasOwn(result.data.errors, field), `invalid document reports ${field}`);
      assert.equal(graph(), before, `${field} rejection left the complete graph and version unchanged`);
    }

    const forgedSupplyId = randomUUID();
    const forgedStepId = randomUUID();
    const forgedDocument = {
      ...doc,
      slug: `ed09-forged-${suffix}`,
      id: randomUUID(),
      version: 900,
      supplies: [{ ...doc.supplies[0], id: forgedSupplyId, guide_id: randomUUID(), position: 900, version: 900 }],
      steps: [{ ...doc.steps[0], id: forgedStepId, guide_id: randomUUID(), position: 900, version: 900 }],
    };
    const forgedCreate = await active.rpc("save_guide", {
      guide_id: forgedId,
      expected_version: 0,
      document: forgedDocument,
      result_status: "published",
    });
    assert.ifError(forgedCreate.error);
    assert.equal(forgedCreate.data.id, forgedId);
    assert.equal(forgedCreate.data.version, 1);
    assert.equal(sql(`select count(*) from public.guide_supplies where guide_id='${forgedId}' and position=1 and id<>'${forgedSupplyId}'`), "1");
    assert.equal(sql(`select count(*) from public.guide_steps where guide_id='${forgedId}' and position=1 and id<>'${forgedStepId}'`), "1");

    const unicodeDocument = {
      ...doc,
      slug: `ed09-unicode-${suffix}`,
      title: "🚲".repeat(80),
      summary: "é".repeat(280),
      compatibility_text: "é".repeat(247000),
      steps: [{ key: "unicode", title: "é".repeat(80), body: "é".repeat(10000) }],
    };
    const unicodeBytes = Number(sql(`select octet_length($payload$${JSON.stringify(unicodeDocument)}$payload$::jsonb::text)`));
    assert.ok(unicodeBytes < 524288 && unicodeBytes > 500000, "Unicode document exercises the serialized byte limit near its ceiling");
    const unicodeSaved = await active.rpc("save_guide", {
      guide_id: unicodeId,
      expected_version: 0,
      document: unicodeDocument,
      result_status: "published",
    });
    assert.ifError(unicodeSaved.error);
    assert.equal(unicodeSaved.data.kind, "saved");
    const unicodePublished = await getPublishedGuide(unicodeDocument.slug);
    assert.equal(unicodePublished?.title, unicodeDocument.title);
    assert.equal(unicodePublished?.summary, unicodeDocument.summary);
    assert.equal(unicodePublished?.steps[0].body, unicodeDocument.steps[0].body);
    assert.equal(unicodePublished?.compatibility_text, unicodeDocument.compatibility_text);

    const simultaneousCreates = await Promise.all([
      active.rpc("save_guide", { guide_id: createRaceId, expected_version: 0, document: { ...doc, title: "Create winner A", slug: `ed09-create-a-${suffix}`, supplies: [{ key: "a", kind: "tool", name: "Tool A" }], steps: [{ key: "a", title: "Step A", body: "Body A" }] }, result_status: "published" }),
      revoked.rpc("save_guide", { guide_id: createRaceId, expected_version: 0, document: { ...doc, title: "Create winner B", slug: `ed09-create-b-${suffix}`, supplies: [{ key: "b", kind: "part", name: "Part B" }], steps: [{ key: "b", title: "Step B", body: "Body B" }] }, result_status: "published" }),
    ]);
    for (const result of simultaneousCreates) assert.ifError(result.error);
    assert.deepEqual(simultaneousCreates.map(result => result.data.kind).sort(), ["conflict", "saved"]);
    const createWinner = simultaneousCreates.find(result => result.data.kind === "saved");
    const winnerPayload = createWinner === simultaneousCreates[0] ? "A" : "B";
    assert.equal(sql(`select version from public.guides where id='${createRaceId}'`), "1");
    assert.equal(sql(`select title from public.guides where id='${createRaceId}'`), `Create winner ${winnerPayload}`);
    assert.equal(sql(`select name from public.guide_supplies where guide_id='${createRaceId}'`), winnerPayload === "A" ? "Tool A" : "Part B");
    assert.equal(sql(`select title || '|' || body from public.guide_steps where guide_id='${createRaceId}'`), winnerPayload === "A" ? "Step A|Body A" : "Step B|Body B");

    const legacyBody = "x".repeat(10001);
    sql(`insert into public.guides (id,slug,title,summary,introduction,difficulty,status,pre_ride_checks)
      values ('${legacyId}','ed09-legacy-${suffix}','Legacy long step','Legacy summary','Legacy introduction','beginner','published',array['Check']);
      insert into public.guide_supplies (guide_id,position,kind,name) values ('${legacyId}',1,'tool','Tool');
      insert into public.guide_steps (guide_id,position,title,body) values ('${legacyId}',1,'Long step','${legacyBody}');`);
    const legacy = await getPublishedGuide(`ed09-legacy-${suffix}`);
    assert.equal(legacy?.steps[0].body, legacyBody, "the public reader retains previously valid long step text");

    const attempts = [
      ["anonymous", anon, true],
      ["ordinary user with editor metadata", ordinary, false],
    ];
    for (const [label, client, lacksExecute] of attempts) {
      const saved = await client.rpc("save_guide", {
        guide_id: guideId,
        expected_version: 1,
        document: { ...doc, title: `Denied ${label}` },
        result_status: "published",
      });
      if (lacksExecute) assert.equal(saved.error?.code, "42501");
      else {
        assert.ifError(saved.error);
        assert.deepEqual(saved.data, { kind: "forbidden" });
      }
      assert.equal(graph(), before, `${label} save left the complete graph unchanged`);

      const unpublished = await client.rpc("unpublish_guide", { guide_id: guideId, expected_version: 1 });
      if (lacksExecute) assert.equal(unpublished.error?.code, "42501");
      else {
        assert.ifError(unpublished.error);
        assert.deepEqual(unpublished.data, { kind: "forbidden" });
      }
      assert.equal(graph(), before, `${label} unpublish left the complete graph unchanged`);
    }

    for (const [table, values] of [
      ["guides", { id: directInsertId, slug: `ed09-denied-${suffix}`, title: "Denied direct insert", summary: "Summary", introduction: "Introduction", difficulty: "beginner", status: "published", pre_ride_checks: ["Check"] }],
      ["guide_supplies", { guide_id: guideId, position: 2, kind: "tool", name: "Unauthorized tool" }],
      ["guide_steps", { guide_id: guideId, position: 2, title: "Unauthorized step", body: "Body" }],
    ]) {
      const insertion = await active.from(table).insert(values);
      assert.equal(insertion.error?.code, "42501", `${table} insert remains denied`);
      const update = await active.from(table).update(table === "guides" ? { title: "Unauthorized update" } : { position: 3 }).eq(table === "guides" ? "id" : "guide_id", guideId);
      assert.equal(update.error?.code, "42501", `${table} update remains denied`);
      const deletion = await active.from(table).delete().eq(table === "guides" ? "id" : "guide_id", guideId);
      assert.equal(deletion.error?.code, "42501", `${table} delete remains denied`);
      assert.equal(graph(), before, `${table} direct writes left the complete graph unchanged`);
    }

    const simultaneousSaves = await Promise.all([
      active.rpc("save_guide", { guide_id: guideId, expected_version: 1, document: { ...doc, title: "Save winner A", supplies: [{ key: "a", kind: "tool", name: "Saved tool A" }], steps: [{ key: "a", title: "Saved step A", body: "Saved body A" }] }, result_status: "published" }),
      revoked.rpc("save_guide", { guide_id: guideId, expected_version: 1, document: { ...doc, title: "Save winner B", supplies: [{ key: "b", kind: "part", name: "Saved part B" }], steps: [{ key: "b", title: "Saved step B", body: "Saved body B" }] }, result_status: "published" }),
    ]);
    for (const result of simultaneousSaves) assert.ifError(result.error);
    assert.deepEqual(simultaneousSaves.map(result => result.data.kind).sort(), ["conflict", "saved"]);
    const saveWinner = simultaneousSaves.find(result => result.data.kind === "saved");
    const saveWinnerLabel = saveWinner === simultaneousSaves[0] ? "A" : "B";
    assert.equal(sql(`select version from public.guides where id='${guideId}'`), "2");
    assert.equal(sql(`select title from public.guides where id='${guideId}'`), `Save winner ${saveWinnerLabel}`);
    assert.equal(sql(`select name from public.guide_supplies where guide_id='${guideId}'`), saveWinnerLabel === "A" ? "Saved tool A" : "Saved part B");
    assert.equal(sql(`select title || '|' || body from public.guide_steps where guide_id='${guideId}'`), saveWinnerLabel === "A" ? "Saved step A|Saved body A" : "Saved step B|Saved body B");

    const transitionSeed = await active.rpc("save_guide", {
      guide_id: transitionRaceId,
      expected_version: 0,
      document: { ...doc, slug: `ed09-transition-${suffix}`, title: "Transition initial" },
      result_status: "published",
    });
    assert.ifError(transitionSeed.error);
    const publishUnpublish = await Promise.all([
      active.rpc("save_guide", { guide_id: transitionRaceId, expected_version: 1, document: { ...doc, slug: `ed09-transition-${suffix}`, title: "Transition published", supplies: [{ key: "updated", kind: "part", name: "Updated part" }], steps: [{ key: "updated", title: "Updated step", body: "Updated body" }] }, result_status: "published" }),
      revoked.rpc("unpublish_guide", { guide_id: transitionRaceId, expected_version: 1 }),
    ]);
    for (const result of publishUnpublish) assert.ifError(result.error);
    assert.deepEqual(publishUnpublish.map(result => result.data.kind).sort(), ["conflict", "saved"]);
    const transitionWinner = publishUnpublish.find(result => result.data.kind === "saved");
    const publishWon = transitionWinner === publishUnpublish[0];
    assert.equal(sql(`select version from public.guides where id='${transitionRaceId}'`), "2");
    assert.equal(sql(`select status from public.guides where id='${transitionRaceId}'`), publishWon ? "published" : "draft");
    assert.equal(sql(`select title from public.guides where id='${transitionRaceId}'`), publishWon ? "Transition published" : "Transition initial");
    assert.equal(sql(`select name from public.guide_supplies where guide_id='${transitionRaceId}'`), publishWon ? "Updated part" : "Wrench");
    assert.equal(sql(`select title || '|' || body from public.guide_steps where guide_id='${transitionRaceId}'`), publishWon ? "Updated step|Updated body" : "Prepare|Place the bike securely.");

    const beforeRevocation = graph();
    sql(`update private.guide_editors set enabled=false where user_id='${users[2]}'`);
    const revokedSave = await revoked.rpc("save_guide", {
      guide_id: guideId,
      expected_version: 2,
      document: { ...doc, title: "Denied after acknowledged revocation" },
      result_status: "published",
    });
    assert.ifError(revokedSave.error);
    assert.deepEqual(revokedSave.data, { kind: "forbidden" });
    const revokedUnpublish = await revoked.rpc("unpublish_guide", { guide_id: guideId, expected_version: 2 });
    assert.ifError(revokedUnpublish.error);
    assert.deepEqual(revokedUnpublish.data, { kind: "forbidden" });
    assert.equal(graph(), beforeRevocation, "revoked session left the complete graph unchanged");
  } catch (error) {
    testError = error;
    throw error;
  } finally {
    const cleanupErrors = [];
    try {
      sql(`delete from public.guides where id in ('${guideId}','${legacyId}','${forgedId}','${unicodeId}','${createRaceId}','${transitionRaceId}','${directInsertId}')`);
    } catch (error) {
      cleanupErrors.push(error);
    }
    for (const userId of users) {
      try {
        const { error } = await admin.auth.admin.deleteUser(userId);
        if (error) cleanupErrors.push(error);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (cleanupErrors.length) {
      throw new AggregateError(testError ? [testError, ...cleanupErrors] : cleanupErrors, "Authorization fixture cleanup failed.");
    }
  }
});
