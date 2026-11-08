import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { sql } from "./support.mjs";

const url = "http://127.0.0.1:54321";
const client = key => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = client(process.env.TEST_SERVICE_KEY);
const editor = client(process.env.TEST_PUBLIC_KEY);
process.env.SUPABASE_URL = url;
process.env.SUPABASE_PUBLISHABLE_KEY = process.env.TEST_PUBLIC_KEY;
const { getPublishedGuide } = await import("../src/lib/guides/queries.ts");
const ordinary = client(process.env.TEST_PUBLIC_KEY);
const run = promisify(execFile);
const raceId = randomUUID(), urlId = randomUUID();
const id = randomUUID(), userId = randomUUID(), otherId = randomUUID();
const suffix = id.replaceAll("-", "");
const failName = `ed03_fail_${suffix}`, delayName = `ed03_delay_${suffix}`;
const password = `Test-${randomUUID()}!`;
const email = `ed03-${userId}@example.test`, otherEmail = `ed03-${otherId}@example.test`;
const document = { slug: `ed03-${id}`, title: "Test repair", summary: "Summary", introduction: "Introduction", difficulty: "beginner", supplies: [{ key: "a", kind: "tool", name: "Tool" }], steps: [{ key: "a", title: "Step", body: "Body" }], pre_ride_checks: ["Check"] };
const save = (version, doc = document, status = "published", caller = editor) => caller.rpc("save_guide", { guide_id: id, expected_version: version, document: doc, result_status: status });

test("transactional guide writes enforce access, publication and conflicts", async () => {
  try {
    for (const [uid, address] of [[userId, email], [otherId, otherEmail]]) {
      const result = await admin.auth.admin.createUser({ id: uid, email: address, password, email_confirm: true });
      assert.ifError(result.error);
    }
    sql(`insert into private.guide_editors(user_id) values ('${userId}')`);
    assert.equal(sql("select private.guide_url_parser_supported()"), "t");
    sql(`begin;
      create or replace function private.guide_url_parser_supported() returns boolean language sql stable set search_path='' as $$ select false $$;
      do $$ begin
        begin perform private.guide_normalize_url('https://example.com'); raise exception 'missing guard';
        exception when raise_exception then if sqlerrm not like 'Unsupported pg_jsonschema URL parser%' then raise; end if; end;
      end $$;
      rollback;`);

    for (const [c, address] of [[editor, email], [ordinary, otherEmail]]) assert.ifError((await c.auth.signInWithPassword({ email: address, password })).error);
    assert.equal((await save(0, document, "published", ordinary)).data.kind, "forbidden");
    for (const bad of ["https://[broken", "https://bad%zz", "https://example.com:99999", "https://999.999.999.999"]) {
      const result = await save(0, { ...document, help_url: bad, help_link_label: "Help" });
      assert.ifError(result.error); assert.equal(result.data.kind, "invalid");
    }
    for (const blank of ["\u00a0", "\ufeff", "\u2003"]) {
      const result = await save(0, { ...document, introduction: blank });
      assert.ifError(result.error); assert.equal(result.data.kind, "invalid");
    }
    for (const changes of [
      { help_url: "https://example.com" },
      { compatibility_image_alt: "Only alt" },
      { supplies: Array.from({ length: 31 }, (_, i) => ({ key: String(i), kind: "tool", name: "Tool" })) },
      { steps: [{ key: "a", title: "Step", body: "x".repeat(10001) }] },
      { steps: [{ key: "a", title: "Step", body: "Body" }, { key: "a", title: "Step", body: "Body" }] },
    ]) {
      const result = await save(0, { ...document, ...changes });
      assert.ifError(result.error); assert.equal(result.data.kind, "invalid");
    }
    const invalidFields = [
      [{ supplies: [{ key: "s", kind: "tool", name: "" }] }, "supplies.0.name"],
      [{ supplies: [{ key: "", kind: "tool", name: "Tool" }] }, "supplies.0.key"],
      [{ supplies: [{ key: "s", kind: "bad", name: "Tool" }] }, "supplies.0.kind"],
      [{ supplies: [{ key: "s", kind: "tool", name: "Tool", quantity_note: 2 }] }, "supplies.0.quantity_note"],
      [{ supplies: [{ key: "s", kind: "tool", name: "Tool", compatibility_note: false }] }, "supplies.0.compatibility_note"],
      [{ steps: [{ key: "s", title: "", body: "Body" }] }, "steps.0.title"],
      [{ steps: [{ key: "s", title: "Title", body: "" }] }, "steps.0.body"],
      [{ steps: [{ key: "", title: "Title", body: "Body" }] }, "steps.0.key"],
      [{ steps: [{ key: "s", title: "Title", body: "Body", image_path: "/images/guides/valves.svg" }] }, "steps.0.image_alt"],
      [{ steps: [{ key: "s", title: "Title", body: "Body", reference_url: "https://example.com" }] }, "steps.0.reference_label"],
      [{ compatibility_image_path: "/images/guides/valves.svg" }, "compatibility_image_alt"],
      [{ steps: [{ key: "s", title: "Title", body: "Body", image_alt: "Alt" }] }, "steps.0.image_path"],
      [{ steps: [{ key: "s", title: "Title", body: "Body", image_caption: "Caption" }] }, "steps.0.image_path"],
      [{ steps: [{ key: "s", title: "Title", body: "Body", reference_label: "Ref" }] }, "steps.0.reference_url"],
      ...["image_path", "image_alt", "image_caption", "reference_url", "reference_label"].map(field => [{ steps: [{ key: "s", title: "Title", body: "Body", [field]: 12 }] }, `steps.0.${field}`]),
      [{ compatibility_image_alt: "Alt" }, "compatibility_image_path"],
      [{ help_link_label: "Help" }, "help_url"],
      [{ source_label: "Source" }, "source_url"],
      [{ help_url: "https://example.com" }, "help_link_label"],
      [{ source_url: "https://example.com" }, "source_label"],
    ];
    for (const [change, field] of invalidFields) {
      const result = await save(0, { ...document, ...change });
      assert.ifError(result.error); assert.equal(result.data.kind, "invalid"); assert.ok(result.data.errors[field], field);
    }
    const urls = [
      "https://example.com:443/path", "https://example.com:8443/a?x=1", "https://127.0.0.1", "https://[::1]:443/a", "https://例え.テスト/自転車", "HTTPS://example.com/path", "  https://example.com/path ", "\thttps://exa\tmple.com/path\r\n", "https:example.com/path", "https:\\\\example.com\\path", "https://@example.com", "https://:@example.com", "https://example.com/?q=\\test", "https://user@example.com", "https://:pass@example.com", "https://%40@example.com", "https://example.com:99999", "https://999.999.999.999", "https://[broken", "https://bad%zz", "http://example.com", "https://example.com:abc", "https://example.com@evil.test", "https://example.com\\@evil.test", "https://example.com/%zz", "\u00a0https://example.com\u00a0", "\ufeffhttps://example.com", "\u0001https://example.com\u001f", "https://example.com/\u00a0", "https://example.com\\@evil.test/path", "https://user%3Apass@example.com", "https://example.com:000443/path"
    ];
    let urlVersion = 0;
    for (const link of urls) {
      let valid;
      try { const parsed = new URL(link); valid = parsed.protocol === "https:" && !parsed.username && !parsed.password; } catch { valid = false; }
      const urlDocument = { ...document, slug: `ed03-${urlId}`, help_url: link, help_link_label: "Help", source_url: link, source_label: "Source", steps: [{ ...document.steps[0], reference_url: link, reference_label: "Reference" }] };
      const result = await editor.rpc("save_guide", { guide_id: urlId, expected_version: urlVersion, document: urlDocument, result_status: "published" });
      assert.ifError(result.error);
      assert.equal(result.data.kind, valid ? "saved" : "invalid", `URL agreement for ${JSON.stringify(link)}`);
      if (valid) {
        urlVersion++;
        const published = await getPublishedGuide(urlDocument.slug);
        assert.ok(published, `published reader accepted ${JSON.stringify(link)}`);
        const original = new URL(link), stored = new URL(published.help_url);
        assert.equal(stored.href, original.href, `normalization preserves URL semantics for ${JSON.stringify(link)}`);
        assert.equal(new URL(published.source_url).href, original.href);
        assert.equal(new URL(published.steps[0].reference_url).href, original.href);
      }
    }
    const created = await save(0, { ...document, compatibility_image_path: "/images/guides/valves.svg", compatibility_image_alt: "Valve diagram", steps: [{ ...document.steps[0], image_path: "/images/guides/valves.svg", image_alt: "Valve diagram" }], supplies: [{ ...document.supplies[0], guide_id: raceId, position: 999 }] }); assert.ifError(created.error); assert.equal(created.data.kind, "saved"); assert.equal(created.data.version, 1);
    const publicGuide = await getPublishedGuide(document.slug);
    assert.equal(publicGuide.title, document.title);
    assert.equal(publicGuide.compatibility_image_path, "/images/guides/valves.svg");
    assert.equal(publicGuide.steps[0].image_alt, "Valve diagram");
    assert.equal(sql(`select count(*) from public.guide_supplies where guide_id='${id}' and position=1`), "1");
    const retry = await save(0); assert.ifError(retry.error); assert.equal(retry.data.kind, "conflict");
    const changes = await Promise.all([save(1, { ...document, title: "First" }), save(1, { ...document, title: "Second" })]);
    for (const result of changes) assert.ifError(result.error);
    assert.deepEqual(changes.map(x => x.data.kind).sort(), ["conflict", "saved"]);
    const raceDocument = { ...document, slug: `ed03-${raceId}` };
    const initialRace = await editor.rpc("save_guide", { guide_id: raceId, expected_version: 0, document: raceDocument, result_status: "published" });
    assert.ifError(initialRace.error); assert.equal(initialRace.data.version, 1);
    const races = await Promise.all([
      editor.rpc("save_guide", { guide_id: raceId, expected_version: 1, document: { ...raceDocument, title: "Concurrent publish" }, result_status: "published" }),
      editor.rpc("unpublish_guide", { guide_id: raceId, expected_version: 1 }),
    ]);
    for (const result of races) assert.ifError(result.error);
    assert.deepEqual(races.map(result => result.data.kind).sort(), ["conflict", "saved"]);
    assert.equal(sql(`select version from public.guides where id='${raceId}'`), "2");
    const before = sql(`select row_to_json(g)::text || coalesce((select json_agg(s order by position)::text from public.guide_supplies s where s.guide_id=g.id),'') || coalesce((select json_agg(s order by position)::text from public.guide_steps s where s.guide_id=g.id),'') from public.guides g where id='${id}'`);
    sql(`create function private.${failName}() returns trigger language plpgsql as $$ begin if new.guide_id='${id}' and new.title='Forced failure' then raise exception 'forced child failure'; end if; return new; end $$; create trigger ${failName} before insert on public.guide_steps for each row execute function private.${failName}();`);
    const failed = await save(2, { ...document, title: "Must roll back", steps: [{ key: "first", title: "First step", body: "Body" }, { key: "second", title: "Forced failure", body: "Body" }] });
    assert.ok(failed.error);
    sql(`drop trigger ${failName} on public.guide_steps; drop function private.${failName}();`);
    const after = sql(`select row_to_json(g)::text || coalesce((select json_agg(s order by position)::text from public.guide_supplies s where s.guide_id=g.id),'') || coalesce((select json_agg(s order by position)::text from public.guide_steps s where s.guide_id=g.id),'') from public.guides g where id='${id}'`);
    assert.equal(after, before);
    const slugChange = await save(2, { ...document, slug: `different-${id}` }); assert.equal(slugChange.data.kind, "invalid");
    const draft = await save(2, document, "draft"); assert.equal(draft.data.kind, "invalid");
    const withdrawn = await editor.rpc("unpublish_guide", { guide_id: id, expected_version: 2 }); assert.ifError(withdrawn.error); assert.equal(withdrawn.data.version, 3);
    const partial = await save(3, { ...document, summary: "", introduction: "", supplies: [], steps: [], pre_ride_checks: [] }, "draft"); assert.ifError(partial.error); assert.equal(partial.data.version, 4);
    sql(`create function private.${delayName}() returns trigger language plpgsql as $$ begin if new.id='${id}' and new.title='Delayed save' then perform pg_sleep(2); end if; return new; end $$; create trigger ${delayName} before update on public.guides for each row execute function private.${delayName}();`);
    const delayed = Promise.resolve(save(4, { ...document, title: "Delayed save" }));
    let sleeping = false;
    for (let i = 0; i < 50 && !sleeping; i++) {
      await new Promise(resolve => setTimeout(resolve, 50));
      sleeping = sql("select count(*) from pg_stat_activity where wait_event='PgSleep'") !== "0";
    }
    assert.ok(sleeping, "save reached the locked transaction");
    let revoked = false;
    const revoke = run("docker", ["exec", "-i", "supabase_db_cubikerepair", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", `update private.guide_editors set enabled=false where user_id='${userId}'`]).then(() => { revoked = true; });
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(revoked, false, "revocation waits for the save lock");
    const delayedResult = await delayed; assert.ifError(delayedResult.error); assert.equal(delayedResult.data.version, 5);
    await revoke;
    assert.equal((await save(5)).data.kind, "forbidden");
    sql(`drop trigger ${delayName} on public.guides; drop function private.${delayName}();`);
  } finally {
    sql(`drop trigger if exists ${failName} on public.guide_steps; drop function if exists private.${failName}(); drop trigger if exists ${delayName} on public.guides; drop function if exists private.${delayName}();`);
    sql(`delete from public.guides where id in ('${id}','${raceId}','${urlId}')`);
    await admin.auth.admin.deleteUser(userId); await admin.auth.admin.deleteUser(otherId);
  }
});
