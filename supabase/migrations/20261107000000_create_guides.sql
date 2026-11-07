create schema if not exists private;

create function private.nonblank_text_array(items text[]) returns boolean
language sql immutable set search_path = '' as $$
  select not exists (select 1 from unnest(items) as item where item is null or item !~ '[^[:space:]]');
$$;

create table public.guides (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(slug) between 1 and 100 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) <= 80 and title ~ '[^[:space:]]'),
  summary text not null check (char_length(summary) <= 280 and summary ~ '[^[:space:]]'),
  introduction text not null check (introduction ~ '[^[:space:]]'),
  difficulty text not null check (difficulty in ('beginner', 'intermediate', 'advanced')),
  status text not null default 'draft' check (status in ('draft', 'published')),
  compatibility_title text,
  compatibility_text text,
  compatibility_example text,
  compatibility_image_path text,
  compatibility_image_alt text,
  compatibility_image_caption text,
  pre_ride_checks text[] not null default '{}',
  help_text text,
  help_url text,
  help_link_label text,
  source_url text,
  source_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint compatibility_image_valid check (compatibility_image_path is null or (compatibility_image_path like '/images/guides/%' and compatibility_image_alt ~ '[^[:space:]]') is true),
  constraint help_link_valid check ((help_url is null and help_link_label is null) or (help_url ~ '^https://' and help_link_label ~ '[^[:space:]]') is true),
  constraint source_link_valid check ((source_url is null and source_label is null) or (source_url ~ '^https://' and source_label ~ '[^[:space:]]') is true),
  constraint checks_not_blank check (private.nonblank_text_array(pre_ride_checks))
);

create table public.guide_supplies (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.guides(id) on delete cascade,
  position integer not null check (position > 0),
  kind text not null check (kind in ('part', 'tool')),
  name text not null check (name ~ '[^[:space:]]'),
  quantity_note text,
  compatibility_note text,
  unique (guide_id, position)
);

create table public.guide_steps (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.guides(id) on delete cascade,
  position integer not null check (position > 0),
  title text not null check (title ~ '[^[:space:]]'),
  body text not null check (body ~ '[^[:space:]]'),
  image_path text,
  image_alt text,
  image_caption text,
  reference_url text,
  reference_label text,
  unique (guide_id, position),
  constraint step_image_valid check (image_path is null or (image_path like '/images/guides/%' and image_alt ~ '[^[:space:]]') is true),
  constraint reference_link_valid check ((reference_url is null and reference_label is null) or (reference_url ~ '^https://' and reference_label ~ '[^[:space:]]') is true)
);

create index guides_published_title_id_idx on public.guides (title, id) where status = 'published';

create function public.set_guide_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger guides_set_updated_at before update on public.guides
for each row execute function public.set_guide_updated_at();

alter table public.guides enable row level security;
alter table public.guide_supplies enable row level security;
alter table public.guide_steps enable row level security;

revoke all on public.guides, public.guide_supplies, public.guide_steps from anon, authenticated;
grant select on public.guides, public.guide_supplies, public.guide_steps to anon, authenticated;

create policy "Public can read published guides" on public.guides
for select to anon, authenticated using (status = 'published');
create policy "Public can read published guide supplies" on public.guide_supplies
for select to anon, authenticated using (exists (select 1 from public.guides where guides.id = guide_supplies.guide_id and guides.status = 'published'));
create policy "Public can read published guide steps" on public.guide_steps
for select to anon, authenticated using (exists (select 1 from public.guides where guides.id = guide_steps.guide_id and guides.status = 'published'));
