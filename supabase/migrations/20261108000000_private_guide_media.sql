insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guide-media', 'guide-media', false, 8388608, array['image/webp'])
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Guide media is unavailable to client roles"
on storage.objects as restrictive for all to anon, authenticated
using (bucket_id <> 'guide-media')
with check (bucket_id <> 'guide-media');

create or replace function private.guide_image_path_valid(path text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    path ~ '^/images/guides/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$'
    or path ~ '^/guide-media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$',
    false
  );
$$;

create function private.guide_media_reference_valid(path text, owner_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    path is null
    or path like '/images/guides/%'
    or (
      path ~ ('^/guide-media/' || owner_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')
      and exists (
        select 1 from storage.objects object
        where object.bucket_id = 'guide-media'
          and object.name = pg_catalog.substr(path, 14)
          and object.metadata ->> 'mimetype' = 'image/webp'
      )
    ),
    false
  );
$$;

revoke all on function private.guide_media_reference_valid(text, uuid) from public, anon, authenticated;

alter table public.guides drop constraint compatibility_image_valid;
alter table public.guides add constraint compatibility_image_valid check (
  compatibility_image_path is null
  or ((compatibility_image_path like '/images/guides/%' or private.guide_image_path_valid(compatibility_image_path)) and compatibility_image_alt ~ '[^[:space:]]') is true
);

alter table public.guide_steps drop constraint step_image_valid;
alter table public.guide_steps add constraint step_image_valid check (
  image_path is null
  or ((image_path like '/images/guides/%' or private.guide_image_path_valid(image_path)) and image_alt ~ '[^[:space:]]') is true
);

create function private.validate_guide_compatibility_image() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.guide_media_reference_valid(new.compatibility_image_path, new.id) then
    raise exception using errcode = '23514', message = 'Invalid guide media reference';
  end if;
  return new;
end;
$$;

create function private.validate_guide_step_image() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.guide_media_reference_valid(new.image_path, new.guide_id) then
    raise exception using errcode = '23514', message = 'Invalid guide media reference';
  end if;
  return new;
end;
$$;

revoke all on function private.validate_guide_compatibility_image(), private.validate_guide_step_image() from public, anon, authenticated;

create trigger guides_validate_media_reference before insert or update of compatibility_image_path, id on public.guides
for each row execute function private.validate_guide_compatibility_image();

create trigger guide_steps_validate_media_reference before insert or update of image_path, guide_id on public.guide_steps
for each row execute function private.validate_guide_step_image();

alter function public.save_guide(uuid, integer, jsonb, text) set schema private;
revoke all on function private.save_guide(uuid, integer, jsonb, text) from public, anon, authenticated;

create function public.save_guide(guide_id uuid, expected_version integer, document jsonb, result_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  field_errors jsonb := '{}'::jsonb;
  media_path text;
  step_index integer := 0;
  steps jsonb;
begin
  perform 1 from private.guide_editors where user_id = (select auth.uid()) and enabled for share;
  if not found then return jsonb_build_object('kind', 'forbidden'); end if;

  if guide_id is not null and jsonb_typeof(document) = 'object' then
    media_path := document->>'compatibility_image_path';
    if media_path like '/guide-media/%' and not private.guide_media_reference_valid(media_path, guide_id) then
      field_errors := field_errors || jsonb_build_object('compatibility_image_path', 'Choose an uploaded image for this guide.');
    end if;
    steps := document->'steps';
    if jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 30 then
      for item in select value from jsonb_array_elements(steps) loop
        media_path := item->>'image_path';
        if jsonb_typeof(item) = 'object' and media_path like '/guide-media/%' and not private.guide_media_reference_valid(media_path, guide_id) then
          field_errors := field_errors || jsonb_build_object('steps.' || step_index || '.image_path', 'Choose an uploaded image for this guide.');
        end if;
        step_index := step_index + 1;
      end loop;
    end if;
  end if;

  if field_errors <> '{}'::jsonb then
    return jsonb_build_object('kind', 'invalid', 'errors', field_errors);
  end if;
  return private.save_guide(guide_id, expected_version, document, result_status);
end;
$$;

revoke all on function public.save_guide(uuid, integer, jsonb, text) from public, anon;
grant execute on function public.save_guide(uuid, integer, jsonb, text) to authenticated;
