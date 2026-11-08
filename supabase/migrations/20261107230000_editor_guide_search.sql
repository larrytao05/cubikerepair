create function public.search_editor_guides(search_text text, guide_status text)
returns setof public.guides
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not (select private.is_guide_editor()) then
    raise exception 'Editor access required' using errcode = '42501';
  end if;
  return query select * from public.guides
    where strpos(lower(title), lower(search_text)) > 0
      and (guide_status = 'all' or status = guide_status);
end;
$$;
revoke all on function public.search_editor_guides(text, text) from public, anon;
grant execute on function public.search_editor_guides(text, text) to authenticated;
