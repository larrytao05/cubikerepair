create extension if not exists pg_jsonschema with schema extensions version '0.3.3';

-- The write API accepts a complete document and replaces its children atomically.
create function private.guide_nonblank(value text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(translate(value, U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF', repeat(' ', 19)) ~ '[^[:space:]]', false);
$$;

create function private.guide_optional(value text) returns text
language sql immutable set search_path = '' as $$ select case when not private.guide_nonblank(value) then null else value end; $$;

create function private.guide_url_parser_supported() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select extversion = '0.3.3' from pg_catalog.pg_extension where extname = 'pg_jsonschema'), false)
    and extensions.jsonb_matches_schema('{"type":"string","format":"uri"}'::json, '"https://[::1]:443/a"'::jsonb)
    and extensions.jsonb_matches_schema('{"type":"string","format":"uri"}'::json, '"https://例え.テスト/自転車"'::jsonb)
    and not extensions.jsonb_matches_schema('{"type":"string","format":"uri"}'::json, '"https://abc.999"'::jsonb)
    and not extensions.jsonb_matches_schema('{"type":"string","format":"uri"}'::json, '"https://example.com:99999"'::jsonb);
$$;

do $$ begin
  if not private.guide_url_parser_supported() then raise exception 'Unsupported pg_jsonschema URL parser; guide writes require version 0.3.3 with WHATWG URI behavior'; end if;
end $$;

create function private.guide_normalize_url(value text) returns text
language plpgsql stable set search_path = '' as $$
declare cleaned text; authority text; userinfo text;
begin
  if value is null then return null; end if;
  if not private.guide_url_parser_supported() then raise exception 'Unsupported pg_jsonschema URL parser; guide writes require version 0.3.3 with WHATWG URI behavior'; end if;
  cleaned := pg_catalog.btrim(value, (select pg_catalog.string_agg(pg_catalog.chr(i), '') from pg_catalog.generate_series(1, 32) i));
  cleaned := pg_catalog.translate(cleaned, E'\t\n\r', '');
  if cleaned !~* '^https:' then return null; end if;
  cleaned := pg_catalog.regexp_replace(cleaned, '^https:[/\\]*', 'https://', 'i');
  if not extensions.jsonb_matches_schema('{"type":"string","format":"uri"}'::json, pg_catalog.to_jsonb(cleaned)) then return null; end if;
  authority := pg_catalog.split_part(pg_catalog.split_part(pg_catalog.split_part(pg_catalog.replace(cleaned, E'\\', '/'), '/', 3), '?', 1), '#', 1);
  if pg_catalog.strpos(authority, '@') > 0 then
    userinfo := pg_catalog.substring(authority, '^(.*)@');
    if userinfo not in ('', ':') then return null; end if;
  end if;
  return cleaned;
end;
$$;

create function private.guide_image_path_valid(path text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(path ~ '^/images/guides/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$', false);
$$;

create function public.save_guide(guide_id uuid, expected_version integer, document jsonb, result_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  existing public.guides%rowtype;
  item jsonb;
  field text;
  errors jsonb := '{}'::jsonb;
  published boolean := result_status = 'published';
  supplies jsonb;
  steps jsonb;
  checks jsonb;
  new_version integer;
  p integer;
begin
  perform 1 from private.guide_editors where user_id = (select auth.uid()) and enabled for share;
  if not found then return jsonb_build_object('kind', 'forbidden'); end if;
  if guide_id is null or expected_version is null or expected_version < 0 then
    return jsonb_build_object('kind', 'invalid', 'errors', jsonb_build_object('version', 'Invalid guide identity or version.'));
  end if;
  -- Serializes creates of the same client-generated ID, including before a row exists.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(guide_id::text, 0));
  select * into existing from public.guides g where g.id = guide_id for update;
  if found then
    if expected_version <> existing.version then
      return jsonb_build_object('kind', 'conflict', 'id', guide_id, 'version', existing.version, 'status', existing.status);
    end if;
    if result_status = 'draft' and existing.status = 'published' then
      return jsonb_build_object('kind', 'invalid', 'errors', jsonb_build_object('status', 'Unpublish before saving a draft.'));
    end if;
  elsif expected_version <> 0 then
    return jsonb_build_object('kind', 'conflict', 'id', guide_id);
  end if;
  if result_status not in ('draft', 'published') or result_status is null then
    errors := errors || jsonb_build_object('status', 'Choose draft or published.');
  end if;
  if jsonb_typeof(document) is distinct from 'object' or octet_length(document::text) > 524288 then
    return jsonb_build_object('kind', 'invalid', 'errors', jsonb_build_object('document', 'Invalid document or document exceeds 512 KiB.'));
  end if;
  foreach field in array array['slug','title','summary','introduction','difficulty'] loop
    if jsonb_typeof(document -> field) is distinct from 'string' then errors := errors || jsonb_build_object(field, 'A text value is required.'); end if;
  end loop;
  foreach field in array array['compatibility_title','compatibility_text','compatibility_example','compatibility_image_path','compatibility_image_alt','compatibility_image_caption','help_text','help_url','help_link_label','source_url','source_label'] loop
    if document ? field and jsonb_typeof(document -> field) not in ('string', 'null') then errors := errors || jsonb_build_object(field, 'Expected text.'); end if;
  end loop;
  supplies := document -> 'supplies'; steps := document -> 'steps'; checks := document -> 'pre_ride_checks';
  if jsonb_typeof(supplies) is distinct from 'array' then errors := errors || jsonb_build_object('supplies', 'Expected an array.'); supplies := '[]'; end if;
  if jsonb_typeof(steps) is distinct from 'array' then errors := errors || jsonb_build_object('steps', 'Expected an array.'); steps := '[]'; end if;
  if jsonb_typeof(checks) is distinct from 'array' then errors := errors || jsonb_build_object('pre_ride_checks', 'Expected an array.'); checks := '[]'; end if;
  if jsonb_array_length(supplies) > 30 then errors := errors || jsonb_build_object('supplies', 'Maximum 30 supplies.'); end if;
  if jsonb_array_length(steps) > 30 then errors := errors || jsonb_build_object('steps', 'Maximum 30 steps.'); end if;
  if jsonb_array_length(checks) > 20 then errors := errors || jsonb_build_object('pre_ride_checks', 'Maximum 20 checks.'); end if;
  if coalesce(document->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(document->>'slug') > 100 then errors := errors || jsonb_build_object('slug', 'Enter a valid slug.'); end if;
  if existing.id is not null and document->>'slug' is distinct from existing.slug then errors := errors || jsonb_build_object('slug', 'A saved slug cannot change.'); end if;
  if not private.guide_nonblank(document->>'title') or char_length(document->>'title') > 80 then errors := errors || jsonb_build_object('title', 'A title of at most 80 characters is required.'); end if;
  if char_length(document->>'summary') > 280 or (published and not private.guide_nonblank(document->>'summary')) then errors := errors || jsonb_build_object('summary', 'A summary of at most 280 characters is required for publication.'); end if;
  if published and not private.guide_nonblank(document->>'introduction') then errors := errors || jsonb_build_object('introduction', 'An introduction is required for publication.'); end if;
  if coalesce(document->>'difficulty', '') not in ('beginner','intermediate','advanced') then errors := errors || jsonb_build_object('difficulty', 'Choose a difficulty.'); end if;
  if private.guide_optional(document->>'help_url') is not null and private.guide_normalize_url(document->>'help_url') is null then errors := errors || jsonb_build_object('help_url', 'Enter a valid HTTPS URL.'); end if;
  if private.guide_optional(document->>'help_url') is null and private.guide_optional(document->>'help_link_label') is not null then errors := errors || jsonb_build_object('help_url', 'A URL is required.'); end if;
  if private.guide_optional(document->>'help_url') is not null and private.guide_optional(document->>'help_link_label') is null then errors := errors || jsonb_build_object('help_link_label', 'A label is required.'); end if;
  if private.guide_optional(document->>'source_url') is not null and private.guide_normalize_url(document->>'source_url') is null then errors := errors || jsonb_build_object('source_url', 'Enter a valid HTTPS URL.'); end if;
  if private.guide_optional(document->>'source_url') is null and private.guide_optional(document->>'source_label') is not null then errors := errors || jsonb_build_object('source_url', 'A URL is required.'); end if;
  if private.guide_optional(document->>'source_url') is not null and private.guide_optional(document->>'source_label') is null then errors := errors || jsonb_build_object('source_label', 'A label is required.'); end if;
  if private.guide_optional(document->>'compatibility_image_path') is not null and not private.guide_image_path_valid(private.guide_optional(document->>'compatibility_image_path')) then errors := errors || jsonb_build_object('compatibility_image_path', 'Enter a valid image path.'); end if;
  if private.guide_optional(document->>'compatibility_image_path') is null and (private.guide_optional(document->>'compatibility_image_alt') is not null or private.guide_optional(document->>'compatibility_image_caption') is not null) then errors := errors || jsonb_build_object('compatibility_image_path', 'An image is required.'); end if;
  if private.guide_optional(document->>'compatibility_image_path') is not null and private.guide_optional(document->>'compatibility_image_alt') is null then errors := errors || jsonb_build_object('compatibility_image_alt', 'Alt text is required.'); end if;
  if published and jsonb_array_length(supplies) = 0 then errors := errors || jsonb_build_object('supplies', 'Add a supply.'); end if;
  if published and jsonb_array_length(steps) = 0 then errors := errors || jsonb_build_object('steps', 'Add a step.'); end if;
  if published and jsonb_array_length(checks) = 0 then errors := errors || jsonb_build_object('pre_ride_checks', 'Add a final check.'); end if;
  p := 0;
  for item in select value from jsonb_array_elements(supplies) loop
    p := p + 1;
    if jsonb_typeof(item) <> 'object' then errors := errors || jsonb_build_object('supplies.' || (p-1), 'Expected an object.'); continue; end if;
    if jsonb_typeof(item->'key') is distinct from 'string' or not private.guide_nonblank(item->>'key') then errors := errors || jsonb_build_object('supplies.' || (p-1) || '.key', 'A row key is required.'); end if;
    if jsonb_typeof(item->'kind') is distinct from 'string' or item->>'kind' not in ('part','tool') then errors := errors || jsonb_build_object('supplies.' || (p-1) || '.kind', 'Choose a supply kind.'); end if;
    if jsonb_typeof(item->'name') is distinct from 'string' or (published and not private.guide_nonblank(item->>'name')) then errors := errors || jsonb_build_object('supplies.' || (p-1) || '.name', 'A supply name is required for publication.'); end if;
    foreach field in array array['quantity_note','compatibility_note'] loop
      if item ? field and jsonb_typeof(item->field) not in ('string','null') then errors := errors || jsonb_build_object('supplies.' || (p-1) || '.' || field, 'Expected text.'); end if;
    end loop;
  end loop;
  if (select count(*) <> count(distinct value->>'key') from jsonb_array_elements(supplies)) then errors := errors || jsonb_build_object('supplies', 'Supply keys must be unique.'); end if;
  p := 0;
  for item in select value from jsonb_array_elements(steps) loop
    p := p + 1;
    if jsonb_typeof(item) <> 'object' then errors := errors || jsonb_build_object('steps.' || (p-1), 'Expected an object.'); continue; end if;
    if jsonb_typeof(item->'key') is distinct from 'string' or not private.guide_nonblank(item->>'key') then errors := errors || jsonb_build_object('steps.' || (p-1) || '.key', 'A row key is required.'); end if;
    if jsonb_typeof(item->'title') is distinct from 'string' or (published and not private.guide_nonblank(item->>'title')) then errors := errors || jsonb_build_object('steps.' || (p-1) || '.title', 'A step title is required for publication.'); end if;
    if jsonb_typeof(item->'body') is distinct from 'string' or char_length(item->>'body') > 10000 or (published and not private.guide_nonblank(item->>'body')) then errors := errors || jsonb_build_object('steps.' || (p-1) || '.body', 'A step body of at most 10,000 characters is required for publication.'); end if;
    foreach field in array array['image_path','image_alt','image_caption','reference_url','reference_label'] loop
      if item ? field and jsonb_typeof(item->field) not in ('string','null') then errors := errors || jsonb_build_object('steps.' || (p-1) || '.' || field, 'Expected text.'); end if;
    end loop;
    if private.guide_optional(item->>'image_path') is not null and not private.guide_image_path_valid(private.guide_optional(item->>'image_path')) then errors := errors || jsonb_build_object('steps.' || (p-1) || '.image_path', 'Enter a valid image path.'); end if;
    if private.guide_optional(item->>'image_path') is null and (private.guide_optional(item->>'image_alt') is not null or private.guide_optional(item->>'image_caption') is not null) then errors := errors || jsonb_build_object('steps.' || (p-1) || '.image_path', 'An image is required.'); end if;
    if private.guide_optional(item->>'image_path') is not null and private.guide_optional(item->>'image_alt') is null then errors := errors || jsonb_build_object('steps.' || (p-1) || '.image_alt', 'Alt text is required.'); end if;
    if private.guide_optional(item->>'reference_url') is not null and private.guide_normalize_url(item->>'reference_url') is null then errors := errors || jsonb_build_object('steps.' || (p-1) || '.reference_url', 'Enter a valid HTTPS URL.'); end if;
    if private.guide_optional(item->>'reference_url') is null and private.guide_optional(item->>'reference_label') is not null then errors := errors || jsonb_build_object('steps.' || (p-1) || '.reference_url', 'A URL is required.'); end if;
    if private.guide_optional(item->>'reference_url') is not null and private.guide_optional(item->>'reference_label') is null then errors := errors || jsonb_build_object('steps.' || (p-1) || '.reference_label', 'A label is required.'); end if;
  end loop;
  if (select count(*) <> count(distinct value->>'key') from jsonb_array_elements(steps)) then errors := errors || jsonb_build_object('steps', 'Step keys must be unique.'); end if;
  p := 0;
  for item in select value from jsonb_array_elements(checks) loop
    if jsonb_typeof(item) <> 'string' or (published and not private.guide_nonblank(item #>> '{}')) then errors := errors || jsonb_build_object('pre_ride_checks.' || p, 'Invalid final check.'); end if;
    p := p + 1;
  end loop;
  if errors <> '{}'::jsonb then return jsonb_build_object('kind', 'invalid', 'errors', errors); end if;
  begin
    if existing.id is null then
      insert into public.guides (id, slug, title, summary, introduction, difficulty, status, compatibility_title, compatibility_text, compatibility_example, compatibility_image_path, compatibility_image_alt, compatibility_image_caption, pre_ride_checks, help_text, help_url, help_link_label, source_url, source_label)
      values (guide_id, document->>'slug', document->>'title', document->>'summary', document->>'introduction', document->>'difficulty', result_status, private.guide_optional(document->>'compatibility_title'), private.guide_optional(document->>'compatibility_text'), private.guide_optional(document->>'compatibility_example'), private.guide_optional(document->>'compatibility_image_path'), private.guide_optional(document->>'compatibility_image_alt'), private.guide_optional(document->>'compatibility_image_caption'), array(select jsonb_array_elements_text(checks)), private.guide_optional(document->>'help_text'), private.guide_normalize_url(private.guide_optional(document->>'help_url')), private.guide_optional(document->>'help_link_label'), private.guide_normalize_url(private.guide_optional(document->>'source_url')), private.guide_optional(document->>'source_label')) returning version into new_version;
    else
      update public.guides set title=document->>'title', summary=document->>'summary', introduction=document->>'introduction', difficulty=document->>'difficulty', status=result_status, compatibility_title=private.guide_optional(document->>'compatibility_title'), compatibility_text=private.guide_optional(document->>'compatibility_text'), compatibility_example=private.guide_optional(document->>'compatibility_example'), compatibility_image_path=private.guide_optional(document->>'compatibility_image_path'), compatibility_image_alt=private.guide_optional(document->>'compatibility_image_alt'), compatibility_image_caption=private.guide_optional(document->>'compatibility_image_caption'), pre_ride_checks=array(select jsonb_array_elements_text(checks)), help_text=private.guide_optional(document->>'help_text'), help_url=private.guide_normalize_url(private.guide_optional(document->>'help_url')), help_link_label=private.guide_optional(document->>'help_link_label'), source_url=private.guide_normalize_url(private.guide_optional(document->>'source_url')), source_label=private.guide_optional(document->>'source_label') where id=guide_id returning version into new_version;
    end if;
    delete from public.guide_supplies s where s.guide_id=save_guide.guide_id;
    delete from public.guide_steps s where s.guide_id=save_guide.guide_id;
    insert into public.guide_supplies (guide_id,position,kind,name,quantity_note,compatibility_note)
      select guide_id, ordinality::integer, value->>'kind', value->>'name', private.guide_optional(value->>'quantity_note'), private.guide_optional(value->>'compatibility_note') from jsonb_array_elements(supplies) with ordinality;
    insert into public.guide_steps (guide_id,position,title,body,image_path,image_alt,image_caption,reference_url,reference_label)
      select guide_id, ordinality::integer, value->>'title', value->>'body', private.guide_optional(value->>'image_path'), private.guide_optional(value->>'image_alt'), private.guide_optional(value->>'image_caption'), private.guide_normalize_url(private.guide_optional(value->>'reference_url')), private.guide_optional(value->>'reference_label') from jsonb_array_elements(steps) with ordinality;
  exception when unique_violation then
    if exists(select 1 from public.guides g where g.slug = document->>'slug' and g.id <> guide_id) then return jsonb_build_object('kind','invalid','errors',jsonb_build_object('slug','This slug is already in use.')); end if;
    raise;
  end;
  return jsonb_build_object('kind','saved','id',guide_id,'version',new_version,'status',result_status);
end;
$$;

create function public.unpublish_guide(guide_id uuid, expected_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare existing public.guides%rowtype; new_version integer;
begin
  perform 1 from private.guide_editors where user_id = (select auth.uid()) and enabled for share;
  if not found then return jsonb_build_object('kind','forbidden'); end if;
  if guide_id is null or expected_version is null or expected_version <= 0 then return jsonb_build_object('kind','invalid','errors',jsonb_build_object('version','Invalid guide identity or version.')); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(guide_id::text, 0));
  select * into existing from public.guides g where g.id=guide_id for update;
  if not found then return jsonb_build_object('kind','conflict','id',guide_id); end if;
  if existing.version <> expected_version then return jsonb_build_object('kind','conflict','id',guide_id,'version',existing.version,'status',existing.status); end if;
  if existing.status <> 'published' then return jsonb_build_object('kind','invalid','errors',jsonb_build_object('status','Guide is not published.')); end if;
  update public.guides set status='draft' where id=guide_id returning version into new_version;
  return jsonb_build_object('kind','saved','id',guide_id,'version',new_version,'status','draft');
end;
$$;
revoke all on function public.save_guide(uuid, integer, jsonb, text), public.unpublish_guide(uuid, integer) from public, anon;
grant execute on function public.save_guide(uuid, integer, jsonb, text), public.unpublish_guide(uuid, integer) to authenticated;
