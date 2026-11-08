create table private.guide_editors (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  added_at timestamptz not null default now()
);

revoke all on private.guide_editors from public, anon, authenticated;
grant usage on schema private to authenticated;

create function private.is_guide_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.guide_editors
    where user_id = (select auth.uid()) and enabled
  );
$$;

revoke all on function private.is_guide_editor() from public, anon;
grant execute on function private.is_guide_editor() to authenticated;

alter table public.guides
  add column version integer not null default 1 check (version > 0),
  drop constraint guides_summary_check,
  add constraint guides_summary_check check (char_length(summary) <= 280),
  drop constraint guides_introduction_check,
  drop constraint checks_not_blank,
  add constraint checks_no_nulls check (array_position(pre_ride_checks, null) is null);

alter table public.guide_supplies drop constraint guide_supplies_name_check;
alter table public.guide_steps drop constraint guide_steps_title_check, drop constraint guide_steps_body_check;

create or replace function public.set_guide_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  new.version = old.version + 1;
  return new;
end;
$$;

create policy "Editors can read guides" on public.guides
for select to authenticated using ((select private.is_guide_editor()));
create policy "Editors can read guide supplies" on public.guide_supplies
for select to authenticated using ((select private.is_guide_editor()));
create policy "Editors can read guide steps" on public.guide_steps
for select to authenticated using ((select private.is_guide_editor()));
