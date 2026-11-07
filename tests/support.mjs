import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter(line => /^[A-Z_]+=/.test(line)).map(line => {
  const i = line.indexOf('=');
  return [line.slice(0, i), line.slice(i + 1).trim().replace(/^['"]|['"]$/g, '')];
}));
const url = new URL(env.SUPABASE_URL);
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname)) throw new Error('Tests require a local loopback Supabase URL');
process.env.SUPABASE_URL = env.SUPABASE_URL;
process.env.SUPABASE_PUBLISHABLE_KEY = env.SUPABASE_PUBLISHABLE_KEY;

export function sql(statement) {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_cubikerepair', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'], { input: `\\set VERBOSITY verbose\n${statement}`,  encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}
export const ids = Array.from({ length: 27 }, () => randomUUID());
export const tag = randomUUID().slice(0, 8);
export const slug = i => `db08-${tag}-${i}`;
export function clean() {
  sql(`delete from public.guides where id in (${ids.map(id => `'${id}'`).join(',')});`);
}
export function setup() {
  clean();
  const rows = ids.map((id, i) => `('${id}', '${slug(i)}', '${i === 25 ? 'Draft fixture' : i === 26 ? `Special ${tag} % _ * \\\\ O''Brien` : `DB08 ${tag} fixture ${String(i).padStart(2, '0')}`}', 'Fixture summary', 'Fixture introduction', 'beginner', '${i === 25 ? 'draft' : 'published'}', array['Final check'])`).join(',');
  sql(`insert into public.guides (id,slug,title,summary,introduction,difficulty,status,pre_ride_checks) values ${rows};
    insert into public.guide_supplies (guide_id,position,kind,name) select id, 9, 'tool', 'Fixture tool' from public.guides where id in (${ids.map(id => `'${id}'`).join(',')});
    insert into public.guide_steps (guide_id,position,title,body) select id, 8, 'Fixture step', 'Fixture body' from public.guides where id in (${ids.map(id => `'${id}'`).join(',')});`);
}
