create function public.is_guide_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_guide_editor();
$$;
revoke all on function public.is_guide_editor() from public, anon;
grant execute on function public.is_guide_editor() to authenticated;
