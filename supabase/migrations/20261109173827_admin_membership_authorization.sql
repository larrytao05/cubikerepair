alter table private.guide_editors
  add column added_by uuid references auth.users(id) on delete set null;

create or replace function public.enable_guide_editor(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
  v_email text;
  v_target uuid;
  v_enabled boolean;
begin
  if v_caller is null then
    raise insufficient_privilege using message = 'Admin access required';
  end if;

  perform 1
  from private.guide_editors
  where user_id = v_caller and enabled
  for share;
  if not found then
    raise insufficient_privilege using message = 'Admin access required';
  end if;

  v_email := lower(btrim(p_email));
  if v_email is null or length(v_email) > 254 or
     v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise invalid_parameter_value using message = 'Invalid email';
  end if;

  select users.id into v_target
  from auth.users as users
  where lower(users.email) = v_email
  order by users.id
  limit 1;
  if v_target is null then
    return 'not_found';
  end if;

  select editors.enabled into v_enabled
  from private.guide_editors as editors
  where editors.user_id = v_target
  for share;

  if found then
    return case when v_enabled then 'already_enabled' else 'disabled' end;
  end if;

  insert into private.guide_editors (user_id, enabled, added_by)
  values (v_target, true, v_caller)
  on conflict (user_id) do nothing;

  if found then
    return 'added';
  end if;

  select editors.enabled into v_enabled
  from private.guide_editors as editors
  where editors.user_id = v_target
  for share;
  return case when v_enabled then 'already_enabled' else 'disabled' end;
end;
$$;

revoke all on function public.enable_guide_editor(text) from public, anon;
grant execute on function public.enable_guide_editor(text) to authenticated;

create or replace function public.list_guide_editors(p_offset integer default 0)
returns table (email text, added_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null then
    raise insufficient_privilege using message = 'Admin access required';
  end if;

  perform 1
  from private.guide_editors
  where user_id = v_caller and enabled
  for share;
  if not found then
    raise insufficient_privilege using message = 'Admin access required';
  end if;

  if p_offset is null or p_offset < 0 or p_offset > 1000000 then
    raise invalid_parameter_value using message = 'Invalid offset';
  end if;

  return query
  select users.email::text, editors.added_at
  from private.guide_editors as editors
  join auth.users as users on users.id = editors.user_id
  where editors.enabled
  order by editors.added_at desc, editors.user_id desc
  offset p_offset
  limit 21;
end;
$$;

revoke all on function public.list_guide_editors(integer) from public, anon;
grant execute on function public.list_guide_editors(integer) to authenticated;
