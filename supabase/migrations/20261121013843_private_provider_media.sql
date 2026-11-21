insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provider-media', 'provider-media', false, 8388608, array['image/webp'])
on conflict (id) do update
set name = excluded.name, public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Provider media is unavailable to client roles"
on storage.objects as restrictive for all to anon, authenticated
using (bucket_id <> 'provider-media')
with check (bucket_id <> 'provider-media');
