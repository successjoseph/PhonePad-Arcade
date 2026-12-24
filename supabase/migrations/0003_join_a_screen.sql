-- Same-room multiplayer: the first phone to type a screen's code owns the island; more phones can type the same code and join as players.
create or replace function public.claim_pairing(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.pairings; n text;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if (select count(*) from public.pair_attempts where uid = auth.uid() and at > now() - interval '5 minutes') >= 10 then
    raise exception 'too many tries, wait a few minutes';
  end if;
  insert into public.pair_attempts (uid) values (auth.uid());
  delete from public.pair_attempts where at < now() - interval '1 day';
  select * into r from public.pairings where code = upper(trim(p_code)) and not closed and expires_at > now() for update;
  if not found then raise exception 'That code is not valid. Check the screen.'; end if;
  select name into n from public.profiles where id = auth.uid();
  if r.claimed_at is null then
    update public.pairings set owner = auth.uid(), claimed_at = now(), expires_at = now() + interval '12 hours' where code = r.code;
    return jsonb_build_object('secret', r.secret, 'name', n, 'uid', auth.uid(), 'expires_at', now() + interval '12 hours', 'host', true);
  end if;
  return jsonb_build_object('secret', r.secret, 'name', n, 'uid', auth.uid(), 'expires_at', r.expires_at, 'host', r.owner = auth.uid());
end $$;
