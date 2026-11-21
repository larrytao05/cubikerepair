import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql } from './support.mjs';

const guide = randomUUID(), listed = randomUUID(), hidden = randomUUID();
const editor = randomUUID(), ordinary = randomUUID();
const key = `rd01-${guide}`;
const claims = id => `set role authenticated; set request.jwt.claim.sub='${id}';`;
const count = (role, table, where) => sql(`${role} select count(*) from public.${table} where ${where};`).split('\n').at(-1);
const rejects = (statement, code) => assert.throws(() => sql(`begin; ${statement}; rollback;`), error => {
  assert.match(String(error.stderr), new RegExp(`ERROR:  ${code}:`));
  return true;
});

before(() => sql(`
  insert into auth.users (id) values ('${editor}'), ('${ordinary}');
  insert into private.guide_editors (user_id) values ('${editor}');
  insert into public.guides (id,slug,title,summary,introduction,difficulty,status)
    values ('${guide}','${key}','First label','x','x','beginner','draft');
  insert into public.repair_providers (id,name,kind,street_address,city,state,zip,is_listed) values
    ('${listed}','Listed','bike_shop','1 Main','Ithaca','NY','14850',true),
    ('${hidden}','Hidden','fixed_location_program','2 Main','Ithaca','NY','14850',false);
`));
after(() => sql(`delete from public.repair_providers where id in ('${listed}','${hidden}'); delete from public.guides where id='${guide}'; delete from auth.users where id in ('${editor}','${ordinary}');`));

test('publication preserves the service key and assignments through draft edits', () => {
  assert.equal(count('', 'repair_services', `guide_id='${guide}'`), '0');
  sql(`update public.guides set status='published' where id='${guide}';
    insert into public.repair_provider_services values ('${listed}','${guide}'), ('${hidden}','${guide}');`);
  assert.equal(sql(`select key || '|' || label from public.repair_services where guide_id='${guide}';`), `${key}|First label`);
  sql(`update public.guides set status='draft' where id='${guide}'; update public.guides set title='Private title' where id='${guide}';`);
  assert.equal(sql(`select key || '|' || label from public.repair_services where guide_id='${guide}';`), `${key}|First label`);
  sql(`update public.guides set title='Republished title', status='published' where id='${guide}';`);
  assert.equal(sql(`select key || '|' || label from public.repair_services where guide_id='${guide}';`), `${key}|Republished title`);
  assert.equal(count('', 'repair_provider_services', `service_guide_id='${guide}'`), '2');
});

test('public and ordinary users see only listed providers and assignments; editors lose hidden access when revoked', () => {
  for (const role of ['set role anon;', claims(ordinary)]) {
    assert.equal(count(role, 'repair_providers', `id in ('${listed}','${hidden}')`), '1');
    assert.equal(count(role, 'repair_provider_services', `service_guide_id='${guide}'`), '1');
    assert.equal(count(role, 'repair_services', `guide_id='${guide}'`), '1');
    for (const table of ['repair_providers', 'repair_services', 'repair_provider_services']) {
      rejects(`${role} insert into public.${table} default values`, '42501');
      rejects(`${role} update public.${table} set ${table === 'repair_providers' ? 'name=name' : table === 'repair_services' ? 'label=label' : 'provider_id=provider_id'}`, '42501');
      rejects(`${role} delete from public.${table}`, '42501');
    }
  }
  assert.equal(count(claims(editor), 'repair_providers', `id='${hidden}'`), '1');
  assert.equal(count(claims(editor), 'repair_provider_services', `provider_id='${hidden}'`), '1');
  sql(`update private.guide_editors set enabled=false where user_id='${editor}';`);
  assert.equal(count(claims(editor), 'repair_providers', `id='${hidden}'`), '0');
  assert.equal(count(claims(editor), 'repair_provider_services', `provider_id='${hidden}'`), '0');
});

test('constraints reject invalid providers, duplicate keys and assignments, and missing references', () => {
  const insert = (name, kind, address) => `insert into public.repair_providers (name,kind,street_address,city,state,zip) values ('${name}','${kind}','${address}','Ithaca','NY','14850')`;
  for (const statement of [insert(' ', 'bike_shop', '1 Main'), insert('Name', 'other', '1 Main'), insert('Name', 'bike_shop', ' ')]) rejects(statement, '23514');
  rejects(`insert into public.repair_provider_services values ('${listed}','${guide}')`, '23505');
  rejects(`insert into public.repair_provider_services values ('${randomUUID()}','${guide}')`, '23503');
  rejects(`insert into public.repair_services (guide_id,key,label) values ('${randomUUID()}','${key}','Duplicate')`, '23505');
});
