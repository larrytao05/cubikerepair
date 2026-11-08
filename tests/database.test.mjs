import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clean, ids, setup, slug, sql, tag } from './support.mjs';

before(setup);
after(clean);
function rejectsSql(statement, code) {
  assert.throws(() => sql(`begin; ${statement}; rollback;`), error => {
    assert.match(String(error.stderr), new RegExp(`ERROR:  ${code}:`));
    return true;
  });
}
test('public roles see only published parents and direct children and cannot write', () => {
  for (const role of ['anon', 'authenticated']) {
    for (const table of ['guides', 'guide_supplies', 'guide_steps']) {
      const column = table === 'guides' ? 'id' : 'guide_id';
      assert.equal(sql(`set role ${role}; select count(*) from public.${table} where ${column} in ('${ids[0]}','${ids[25]}');`), 'SET\n1');
      const insert = table === 'guides'
        ? `insert into public.guides (slug,title,summary,introduction,difficulty) values ('db08-${tag}-write','x','x','x','beginner')`
        : table === 'guide_supplies'
          ? `insert into public.guide_supplies (guide_id,position,kind,name) values ('${ids[0]}',100,'tool','x')`
          : `insert into public.guide_steps (guide_id,position,title,body) values ('${ids[0]}',100,'x','x')`;
      for (const statement of [insert, `update public.${table} set ${column}=${column} where ${column}='${ids[0]}'`, `delete from public.${table} where ${column}='${ids[0]}'`]) {
        rejectsSql(`set role ${role}; ${statement}`, '42501');
      }
    }
  }
});
test('schema rejects duplicate slugs, invalid fields, orphans and duplicate positions', () => {
  const bad = [
    [`insert into public.guides (slug,title,summary,introduction,difficulty) values ('${slug(0)}','x','x','x','beginner')`, '23505'],
    [`insert into public.guides (slug,title,summary,introduction,difficulty,status) values ('db08-${tag}-invalid','x','x','x','beginner','invalid')`, '23514'],
    [`insert into public.guides (slug,title,summary,introduction,difficulty) values ('Bad slug','x','x','x','beginner')`, '23514'],
    [`insert into public.guides (slug,title,summary,introduction,difficulty) values ('db08-${tag}-invalid',' ','x','x','beginner')`, '23514'],
    [`insert into public.guide_supplies (guide_id,position,kind,name) values ('00000000-0000-4000-8000-000000000000',1,'tool','x')`, '23503'],
    [`insert into public.guide_supplies (guide_id,position,kind,name) values ('${ids[0]}',9,'tool','x')`, '23505'],
    [`insert into public.guide_steps (guide_id,position,title,body) values ('${ids[0]}',8,'x','x')`, '23505'],
  ];
  for (const [statement, code] of bad) rejectsSql(statement, code);
});


test('seed can be applied twice without duplicates or touching fixture rows', () => {
  const seed = readFileSync('supabase/seed.sql', 'utf8').replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, '');
  const output = sql(`begin; ${seed} ${seed}
    select count(*) from public.guide_supplies where guide_id='ed1b477a-63b6-4f86-833b-63ce37da5d01';
    select count(*) from public.guide_steps where guide_id='ed1b477a-63b6-4f86-833b-63ce37da5d01';
    select count(*) from public.guides where id in (${ids.map(id => `'${id}'`).join(',')}); rollback;`);
  assert.match(output, /\n4\n5\n27\nROLLBACK$/);
});

test('editor membership grants draft reads and revocation takes effect on the next request', () => {
  const editor = ids[1];
  const user = ids[2];
  const claims = id => `set role authenticated; set request.jwt.claim.sub='${id}';`;
  try {
    sql(`insert into auth.users (id) values ('${editor}'), ('${user}');
      insert into private.guide_editors (user_id) values ('${editor}');
      update public.guides set summary='', introduction='', pre_ride_checks=array['', '  '] where id='${ids[25]}';
      update public.guide_supplies set name='' where guide_id='${ids[25]}';
      update public.guide_steps set title='', body='' where guide_id='${ids[25]}';`);
    for (const table of ['guides', 'guide_supplies', 'guide_steps']) {
      const column = table === 'guides' ? 'id' : 'guide_id';
      for (const [identity, expected] of [[editor, '1'], [user, '0']]) {
        assert.match(sql(`${claims(identity)} select count(*) from public.${table} where ${column}='${ids[25]}';`), new RegExp(`\\n${expected}$`));
      }
      assert.match(sql(`set role anon; select count(*) from public.${table} where ${column}='${ids[25]}';`), /\n0$/);
    }
    rejectsSql(`${claims(user)} insert into private.guide_editors (user_id) values ('${user}')`, '42501');
    rejectsSql(`${claims(editor)} update public.guides set title='Unauthorized' where id='${ids[25]}'`, '42501');
    assert.equal(sql(`select version from public.guides where id='${ids[25]}';`), '2');
    sql(`update private.guide_editors set enabled=false where user_id='${editor}';`);
    assert.match(sql(`${claims(editor)} select count(*) from public.guides where id='${ids[25]}';`), /\n0$/);
  } finally {
    sql(`delete from auth.users where id in ('${editor}', '${user}');`);
  }
});

test('the same signed-in API session loses draft access after revocation', async () => {
  const editor = ids[3];
  const email = `ed01-${tag}@example.test`;
  const password = `test-${tag}-password`;
  try {
    sql(`insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('${editor}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${email}', extensions.crypt('${password}', extensions.gen_salt('bf')), now(), now(), now(), '', '', '', '', '', '', '', '');
      insert into private.guide_editors (user_id) values ('${editor}');`);
    const login = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    const { access_token: token } = await login.json();
    const read = async table => {
      const column = table === 'guides' ? 'id' : 'guide_id';
      const response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${table}?${column}=eq.${ids[25]}&select=id`, {
        headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      });
      assert.equal(response.status, 200);
      return (await response.json()).length;
    };
    for (const table of ['guides', 'guide_supplies', 'guide_steps']) assert.equal(await read(table), 1);
    sql(`update private.guide_editors set enabled=false where user_id='${editor}';`);
    for (const table of ['guides', 'guide_supplies', 'guide_steps']) assert.equal(await read(table), 0);
  } finally {
    sql(`delete from auth.users where id='${editor}';`);
  }
});
