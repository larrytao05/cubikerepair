create function public.save_provider(provider_id uuid, expected_version integer, document jsonb, service_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare existing public.repair_providers%rowtype; errors jsonb := '{}'::jsonb; field text; photo text; alt text; new_version integer;
begin
  perform 1 from private.guide_editors where user_id = (select auth.uid()) and enabled for share;
  if not found then return jsonb_build_object('kind','forbidden'); end if;
  if provider_id is null or expected_version is null or expected_version < 0 then return jsonb_build_object('kind','invalid','errors',jsonb_build_object('version','Invalid provider identity or version.')); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(provider_id::text, 0));
  select * into existing from public.repair_providers p where p.id = provider_id for update;
  if (found and existing.version <> expected_version) or (not found and expected_version <> 0) then return jsonb_build_object('kind','conflict','id',provider_id); end if;
  if jsonb_typeof(document) is distinct from 'object' or octet_length(document::text) > 32768 then return jsonb_build_object('kind','invalid','errors',jsonb_build_object('document','Invalid provider details.')); end if;
  foreach field in array array['name','kind','street_address','city','state','zip'] loop
    if jsonb_typeof(document->field) is distinct from 'string' or not private.guide_nonblank(document->>field) or char_length(document->>field) > 300 then errors := errors || jsonb_build_object(field,'A value of at most 300 characters is required.'); end if;
  end loop;
  foreach field in array array['phone','website','visit_notes','photo_path','photo_alt'] loop
    if document ? field and jsonb_typeof(document->field) not in ('string','null') then errors := errors || jsonb_build_object(field,'Expected text.'); end if;
    if char_length(document->>field) > 4000 then errors := errors || jsonb_build_object(field,'Value is too long.'); end if;
  end loop;
  if coalesce(document->>'kind','') not in ('bike_shop','fixed_location_program') then errors := errors || jsonb_build_object('kind','Choose a provider type.'); end if;
  if private.guide_optional(document->>'website') is not null and private.guide_normalize_url(document->>'website') is null then errors := errors || jsonb_build_object('website','Enter a valid HTTPS URL.'); end if;
  photo := private.guide_optional(document->>'photo_path'); alt := private.guide_optional(document->>'photo_alt');
  if (photo is null) <> (alt is null) then errors := errors || jsonb_build_object('photo_path','A photo and descriptive alt text are required together.'); end if;
  if photo is not null and (photo !~ ('^/provider-media/' || provider_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$') or not exists (select 1 from storage.objects where bucket_id = 'provider-media' and name = substring(photo from 17))) then errors := errors || jsonb_build_object('photo_path','Choose an uploaded photo for this provider.'); end if;
  if service_ids is null or cardinality(service_ids) > 1000 or cardinality(service_ids) <> (select count(distinct s) from unnest(service_ids) s) or exists (select 1 from unnest(service_ids) s where not exists (select 1 from public.repair_services r where r.guide_id = s)) then errors := errors || jsonb_build_object('services','Select valid repair services.'); end if;
  if errors <> '{}'::jsonb then return jsonb_build_object('kind','invalid','errors',errors); end if;
  if existing.id is null then
    insert into public.repair_providers (id,name,kind,street_address,city,state,zip,phone,website,visit_notes,photo_path,photo_alt) values (provider_id,btrim(document->>'name'),document->>'kind',btrim(document->>'street_address'),btrim(document->>'city'),btrim(document->>'state'),btrim(document->>'zip'),private.guide_optional(document->>'phone'),private.guide_normalize_url(private.guide_optional(document->>'website')),private.guide_optional(document->>'visit_notes'),photo,alt) returning version into new_version;
  else
    update public.repair_providers set name=btrim(document->>'name'),kind=document->>'kind',street_address=btrim(document->>'street_address'),city=btrim(document->>'city'),state=btrim(document->>'state'),zip=btrim(document->>'zip'),phone=private.guide_optional(document->>'phone'),website=private.guide_normalize_url(private.guide_optional(document->>'website')),visit_notes=private.guide_optional(document->>'visit_notes'),photo_path=photo,photo_alt=alt where id=provider_id returning version into new_version;
  end if;
  delete from public.repair_provider_services where repair_provider_services.provider_id = save_provider.provider_id;
  insert into public.repair_provider_services (provider_id,service_guide_id) select provider_id, s from unnest(service_ids) s;
  return jsonb_build_object('kind','saved','id',provider_id,'version',new_version);
end;
$$;
create function public.set_provider_visibility(provider_id uuid, expected_version integer, listed boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare existing public.repair_providers%rowtype; new_version integer;
begin
  perform 1 from private.guide_editors where user_id = (select auth.uid()) and enabled for share;
  if not found then return jsonb_build_object('kind','forbidden'); end if;
  if provider_id is null or expected_version is null or expected_version < 1 or listed is null then return jsonb_build_object('kind','invalid','errors',jsonb_build_object('version','Invalid provider identity or version.')); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(provider_id::text, 0));
  select * into existing from public.repair_providers p where p.id = provider_id for update;
  if not found or existing.version <> expected_version then return jsonb_build_object('kind','conflict','id',provider_id); end if;
  if listed and existing.photo_path is not null and not exists (select 1 from storage.objects where bucket_id='provider-media' and name=substring(existing.photo_path from 17)) then return jsonb_build_object('kind','invalid','errors',jsonb_build_object('photo_path','The saved photo is unavailable.')); end if;
  update public.repair_providers set is_listed=listed where id=provider_id returning version into new_version;
  return jsonb_build_object('kind','saved','id',provider_id,'version',new_version);
end;
$$;
revoke all on function public.save_provider(uuid,integer,jsonb,uuid[]), public.set_provider_visibility(uuid,integer,boolean) from public, anon;
grant execute on function public.save_provider(uuid,integer,jsonb,uuid[]), public.set_provider_visibility(uuid,integer,boolean) to authenticated;
