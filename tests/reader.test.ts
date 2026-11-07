import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { clean, ids, setup, slug, sql, tag } from './support.mjs';
import { getPublishedGuide, listPublishedGuides } from '../src/lib/guides/queries';

before(setup);
after(clean);
test('literal search, normalization, ordering, paging and out-of-range count', async () => {
  for (const query of ['%', '_', '*', '\\', "O'Brien"]) {
    const result = await listPublishedGuides({ query });
    assert.ok(result.guides.some(guide => guide.slug === slug(26)), query);
    assert.ok(!result.guides.some(guide => guide.slug === slug(0)), query);
  }
  const first = await listPublishedGuides({ query: `  db08 ${tag} FIXTURE  `, page: 'invalid' });
  assert.equal(first.query, `db08 ${tag} FIXTURE`);
  assert.equal(first.count, 25);
  assert.equal(first.guides.length, 20);
  assert.deepEqual(first.guides.map(g => g.title), [...first.guides.map(g => g.title)].sort());
  assert.equal((await listPublishedGuides({ query: `DB08 ${tag} fixture`, page: 2 })).guides.length, 5);
  const beyond = await listPublishedGuides({ query: `DB08 ${tag} fixture`, page: 99 });
  assert.equal(beyond.count, 25);
  assert.equal(beyond.guides.length, 0);
  assert.equal((await listPublishedGuides({ query: 'x'.repeat(101) })).query.length, 100);
  sql(`update public.guides set title='Tie ${tag}' where id in ('${ids[0]}','${ids[1]}')`);
  const ties = await listPublishedGuides({ query: `Tie ${tag}` });
  assert.deepEqual(ties.guides.map(g => g.id), [ids[0], ids[1]].sort());
});
test('detail sorts sparse children, hides drafts and rejects invalid content', async () => {
  sql(`insert into public.guide_supplies (guide_id,position,kind,name) values ('${ids[0]}',2,'part','First'); insert into public.guide_steps (guide_id,position,title,body) values ('${ids[0]}',3,'First step','Text');`);
  const guide = await getPublishedGuide(slug(0));
  assert.deepEqual(guide?.supplies.map(s => s.position), [2, 9]);
  assert.deepEqual(guide?.steps.map(s => s.position), [3, 8]);
  assert.equal(await getPublishedGuide(slug(25)), null);
  assert.equal(await getPublishedGuide('unknown-db08'), null);
  sql(`update public.guides set help_url='https://example.com', help_link_label='Link', compatibility_image_path='/images/guides/../bad.svg', compatibility_image_alt='Bad' where id='${ids[0]}';`);
  await assert.rejects(getPublishedGuide(slug(0)), /Invalid published guide content/);
});
test('unavailable database throws instead of returning empty data', async () => {
  const original = process.env.SUPABASE_URL;
  process.env.SUPABASE_URL = 'http://127.0.0.1:1';
  try { await assert.rejects(listPublishedGuides({}), /Unable to load/); await assert.rejects(getPublishedGuide(slug(0)), /Unable to load/); }
  finally { process.env.SUPABASE_URL = original; }
});
