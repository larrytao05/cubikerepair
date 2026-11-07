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
