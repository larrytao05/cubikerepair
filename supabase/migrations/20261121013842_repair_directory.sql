create table public.repair_providers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name ~ '[^[:space:]]'),
  kind text not null check (kind in ('bike_shop', 'fixed_location_program')),
  street_address text not null check (street_address ~ '[^[:space:]]'),
  city text not null check (city ~ '[^[:space:]]'),
  state text not null check (state ~ '[^[:space:]]'),
  zip text not null check (zip ~ '[^[:space:]]'),
  phone text,
  website text,
  visit_notes text,
  photo_path text,
  photo_alt text,
  is_listed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0)
);

create table public.repair_services (
  guide_id uuid primary key references public.guides(id) on delete cascade,
  key text not null unique check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  label text not null check (label ~ '[^[:space:]]')
);

create table public.repair_provider_services (
  provider_id uuid not null references public.repair_providers(id) on delete cascade,
  service_guide_id uuid not null references public.repair_services(guide_id) on delete cascade,
  primary key (provider_id, service_guide_id)
);

create index repair_provider_services_service_idx on public.repair_provider_services (service_guide_id, provider_id);
create index repair_providers_listed_name_idx on public.repair_providers (name, id) where is_listed;

create function private.sync_repair_service() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' then
    insert into public.repair_services (guide_id, key, label)
    values (new.id, new.slug, new.title)
    on conflict (guide_id) do update set label = excluded.label;
  end if;
  return new;
end;
$$;
revoke all on function private.sync_repair_service() from public, anon, authenticated;

create trigger guides_sync_repair_service after insert or update on public.guides
for each row execute function private.sync_repair_service();

insert into public.repair_services (guide_id, key, label)
select id, slug, title from public.guides where status = 'published';

create function private.set_repair_provider_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  new.version = old.version + 1;
  return new;
end;
$$;
create trigger repair_providers_set_updated_at before update on public.repair_providers
for each row execute function private.set_repair_provider_updated_at();

alter table public.repair_providers enable row level security;
alter table public.repair_services enable row level security;
alter table public.repair_provider_services enable row level security;
revoke all on public.repair_providers, public.repair_services, public.repair_provider_services from public, anon, authenticated;
grant select on public.repair_providers, public.repair_services, public.repair_provider_services to anon, authenticated;

create policy "Public can read listed providers" on public.repair_providers
for select to anon, authenticated using (is_listed);
create policy "Editors can read providers" on public.repair_providers
for select to authenticated using ((select private.is_guide_editor()));
create policy "Public can read repair services" on public.repair_services
for select to anon, authenticated using (true);
create policy "Public can read listed provider services" on public.repair_provider_services
for select to anon, authenticated using (
  exists (select 1 from public.repair_providers where id = provider_id and is_listed)
);
create policy "Editors can read provider services" on public.repair_provider_services
for select to authenticated using ((select private.is_guide_editor()));
