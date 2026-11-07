create function public.search_published_guides(search_text text)
returns setof public.guides
language sql stable security invoker
set search_path = ''
as $$
  select * from public.guides
  where status = 'published'
    and strpos(lower(title), lower(search_text)) > 0;
$$;

revoke all on function public.search_published_guides(text) from public;
grant execute on function public.search_published_guides(text) to anon, authenticated;
