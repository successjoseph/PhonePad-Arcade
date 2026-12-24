-- A player can change the display name on their own account.
create or replace function public.set_my_name(p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n text := trim(coalesce(p_name, ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if n !~ '^[[:alnum:] _.''-]{2,12}$' then raise exception 'Use 2 to 12 letters, numbers or spaces'; end if;
  if exists (select 1 from public.profiles where lower(name) = lower(n) and id <> auth.uid()) then raise exception 'That name is taken'; end if;
  update public.profiles set name = n where id = auth.uid();
  return jsonb_build_object('name', n);
end $$;
revoke all on function public.set_my_name(text) from public, anon;
grant execute on function public.set_my_name(text) to authenticated;
