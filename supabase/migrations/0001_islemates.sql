-- Islemates: accounts, saved worlds, screen pairing, and save checks.
-- Everything the browser may do goes through the functions below. Tables are closed to direct writes.

-- ---------- Profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  pad_cfg jsonb,
  created_at timestamptz not null default now(),
  constraint profiles_name_ok check (name ~ '^[[:alnum:] _.''-]{2,12}$')
);
create unique index profiles_name_key on public.profiles (lower(name));

-- A profile appears by itself when someone signs up. The display name comes from the sign-up form.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare n text := left(trim(coalesce(new.raw_user_meta_data ->> 'name', '')), 12);
begin
  if n !~ '^[[:alnum:] _.''-]{2,12}$' then n := 'Player'; end if;
  if exists (select 1 from public.profiles where lower(name) = lower(n)) then
    n := left(n, 8) || (1000 + floor(random() * 9000))::int;
  end if;
  insert into public.profiles (id, name) values (new.id, n);
  insert into public.worlds (owner) values (new.id);
  return new;
end $$;

-- ---------- Worlds (one island per player for now) ----------
create table public.worlds (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique references auth.users (id) on delete cascade,
  name text not null default 'My island',
  snapshot jsonb,
  backup jsonb,
  backup_at timestamptz,
  game_time numeric not null default 0,
  saved_at timestamptz,
  imported_at timestamptz,
  created_at timestamptz not null default now()
);

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Pairing a screen with a phone ----------
create table public.pairings (
  code text primary key,
  secret text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  owner uuid references auth.users (id) on delete cascade,
  claimed_at timestamptz,
  closed boolean not null default false
);
create table public.pair_attempts (
  uid uuid not null,
  at timestamptz not null default now()
);
create index pair_attempts_uid_at on public.pair_attempts (uid, at);

alter table public.profiles enable row level security;
alter table public.worlds enable row level security;
alter table public.pairings enable row level security;
alter table public.pair_attempts enable row level security;
create policy profiles_own on public.profiles for select to authenticated using (id = auth.uid());
create policy worlds_own on public.worlds for select to authenticated using (owner = auth.uid());
revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.worlds to authenticated;

-- ---------- Save checks (level 2) ----------
-- The sum of everything the clan holds: stock, every bag and chest ("inv" anywhere), the host stash.
create or replace function public.isle_sum(s jsonb) returns numeric
language sql immutable set search_path = public as $$
  select coalesce(sum((v #>> '{}')::numeric), 0)
  from (
    select v from jsonb_path_query(s, 'lax $.**.inv.*') v
    union all select v from jsonb_path_query(s, 'lax $.stock.*') v
    union all select v from jsonb_path_query(s, 'lax $.hostStash.*') v
  ) q where jsonb_typeof(v) = 'number';
$$;

create or replace function public.isle_count(j jsonb) returns int
language sql immutable as $$
  select case jsonb_typeof(j)
    when 'object' then (select count(*)::int from jsonb_object_keys(j))
    when 'array' then jsonb_array_length(j)
    else 0 end;
$$;

-- Returns why a save is refused, or null when it looks like honest play.
--   prev: the world as last saved (null when importing or for a first save)
--   elapsed: real seconds since that save
create or replace function public.isle_check(prev jsonb, nxt jsonb, elapsed numeric) returns text
language plpgsql immutable set search_path = public as $$
declare
  t numeric; heroes int; tot numeric; nb int; pt numeric; pb int; pt_time numeric; dt numeric;
begin
  if nxt is null or jsonb_typeof(nxt) <> 'object' then return 'That is not a saved world'; end if;
  if nxt ->> 'game' is distinct from 'outpost' or nxt ->> 'v' is distinct from '1' then return 'Unknown world format'; end if;
  if pg_column_size(nxt) > 16000000 then return 'The world is too large'; end if;
  if coalesce(nxt ->> 'time', '') !~ '^[0-9]+(\.[0-9]+)?$' then return 'The world clock is missing'; end if;
  t := (nxt ->> 'time')::numeric;
  heroes := greatest(1, isle_count(nxt -> 'clan') + isle_count(nxt -> 'chars'));
  tot := isle_sum(nxt);
  nb := isle_count(nxt -> 'builds');
  if isle_count(nxt -> 'clan') > 60 then return 'Too many bots'; end if;
  -- What a world of this age can hold at most (about 12 items a second per hero, 4 pieces a second).
  if tot > 800 + t * 12 * heroes then return 'More resources than a world this young can hold'; end if;
  if nb > 300 + t * 4 * heroes then return 'More buildings than a world this young can hold'; end if;
  if prev is null then return null; end if;

  pt := isle_sum(prev); pb := isle_count(prev -> 'builds'); pt_time := coalesce((prev ->> 'time')::numeric, 0);
  if nxt ->> 'seed' is distinct from prev ->> 'seed' then
    if t < 300 then return null; end if; -- a brand new island replaces the old one
    return 'This is a different island';
  end if;
  dt := t - pt_time;
  if dt < -5 then return 'The world clock went backwards'; end if;
  if dt > elapsed * 3 + 60 then return 'The world clock moved faster than real time'; end if;
  dt := least(greatest(dt, 0), 1800);
  if tot - pt > 400 + (dt + 30) * 12 * heroes then return 'Resources grew faster than play allows'; end if;
  if nb - pb > 100 + (dt + 30) * 4 * heroes then return 'Buildings grew faster than play allows'; end if;
  return null;
end $$;

-- Stores a checked snapshot for one owner. Only the functions below call this.
create or replace function public.isle_save(p_owner uuid, p_snapshot jsonb, p_import boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w public.worlds; why text; el numeric;
begin
  select * into w from public.worlds where owner = p_owner for update;
  if not found then insert into public.worlds (owner) values (p_owner) returning * into w; end if;
  if w.saved_at is not null and w.saved_at > now() - interval '3 seconds' and not p_import then
    raise exception 'saving too fast' using errcode = 'P0001';
  end if;
  el := case when w.saved_at is null then 0 else extract(epoch from now() - w.saved_at) end;
  why := public.isle_check(case when p_import or w.snapshot is null then null else w.snapshot end, p_snapshot, el);
  if why is not null then raise exception 'save refused: %', why using errcode = 'P0001'; end if;
  update public.worlds set
    backup = case when snapshot is not null and (backup_at is null or backup_at < now() - interval '30 minutes') then snapshot else backup end,
    backup_at = case when snapshot is not null and (backup_at is null or backup_at < now() - interval '30 minutes') then now() else backup_at end,
    snapshot = p_snapshot, game_time = (p_snapshot ->> 'time')::numeric, saved_at = now(),
    imported_at = case when p_import then now() else imported_at end
  where id = w.id;
  return jsonb_build_object('saved_at', now());
end $$;

-- ---------- What a signed-in phone can do ----------
create or replace function public.my_profile() returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'name', name, 'pad_cfg', pad_cfg) from public.profiles where id = auth.uid();
$$;

create or replace function public.save_pad_cfg(p_cfg jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_cfg is not null and pg_column_size(p_cfg) > 4000 then raise exception 'layout too large'; end if;
  update public.profiles set pad_cfg = p_cfg where id = auth.uid();
end $$;

create or replace function public.my_world() returns jsonb
language plpgsql security definer set search_path = public as $$
declare w public.worlds;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select * into w from public.worlds where owner = auth.uid();
  if not found then insert into public.worlds (owner) values (auth.uid()) returning * into w; end if;
  return jsonb_build_object('id', w.id, 'name', w.name, 'snapshot', w.snapshot, 'saved_at', w.saved_at);
end $$;

create or replace function public.save_my_world(p_snapshot jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  return public.isle_save(auth.uid(), p_snapshot, false);
end $$;

-- A world played offline on the phone can be uploaded once a week; it still has to pass the age checks.
create or replace function public.import_my_world(p_snapshot jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w public.worlds;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select * into w from public.worlds where owner = auth.uid();
  if found and w.imported_at is not null and w.imported_at > now() - interval '7 days' then
    raise exception 'an import was done this week' using errcode = 'P0001';
  end if;
  return public.isle_save(auth.uid(), p_snapshot, true);
end $$;

-- ---------- Pairing ----------
create or replace function public.create_pairing() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text; s text; tries int := 0; b bytea;
begin
  delete from public.pairings where expires_at < now() - interval '1 hour';
  if (select count(*) from public.pairings where claimed_at is null and expires_at > now()) > 20000 then
    raise exception 'busy, try again in a minute';
  end if;
  loop
    b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    c := '';
    for i in 0..5 loop c := c || substr(alphabet, 1 + (get_byte(b, i) % 31), 1); end loop;
    exit when not exists (select 1 from public.pairings where code = c);
    tries := tries + 1; if tries > 20 then raise exception 'no free code'; end if;
  end loop;
  s := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.pairings (code, secret, expires_at) values (c, s, now() + interval '10 minutes');
  return jsonb_build_object('code', c, 'secret', s, 'expires_at', now() + interval '10 minutes');
end $$;

-- The waiting screen asks whether a phone has claimed it.
create or replace function public.pairing_status(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.pairings; n text;
begin
  select * into r from public.pairings where secret = p_secret;
  if not found or r.expires_at < now() or r.closed then return jsonb_build_object('state', 'expired'); end if;
  if r.claimed_at is null then return jsonb_build_object('state', 'waiting'); end if;
  select name into n from public.profiles where id = r.owner;
  return jsonb_build_object('state', 'claimed', 'name', n, 'expires_at', r.expires_at);
end $$;

-- A signed-in phone types the code shown on the screen.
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
  select * into r from public.pairings where code = upper(trim(p_code)) and claimed_at is null and not closed and expires_at > now() for update;
  if not found then raise exception 'That code is not valid. Check the screen.'; end if;
  update public.pairings set owner = auth.uid(), claimed_at = now(), expires_at = now() + interval '12 hours' where code = r.code;
  select name into n from public.profiles where id = auth.uid();
  return jsonb_build_object('secret', r.secret, 'name', n, 'uid', auth.uid(), 'expires_at', now() + interval '12 hours');
end $$;

-- The paired screen loads and saves the owner's island with its secret. It never holds a login.
create or replace function public.pairing_world(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.pairings; w public.worlds;
begin
  select * into r from public.pairings where secret = p_secret and claimed_at is not null and not closed and expires_at > now();
  if not found then raise exception 'This screen is no longer paired'; end if;
  select * into w from public.worlds where owner = r.owner;
  if not found then insert into public.worlds (owner) values (r.owner) returning * into w; end if;
  return jsonb_build_object('id', w.id, 'name', w.name, 'snapshot', w.snapshot);
end $$;

create or replace function public.pairing_save(p_secret text, p_snapshot jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.pairings;
begin
  select * into r from public.pairings where secret = p_secret and claimed_at is not null and not closed and expires_at > now();
  if not found then raise exception 'This screen is no longer paired'; end if;
  return public.isle_save(r.owner, p_snapshot, false);
end $$;

create or replace function public.pairing_close(p_secret text) returns void
language sql security definer set search_path = public as $$
  update public.pairings set closed = true where secret = p_secret;
$$;

create or replace function public.close_my_pairings() returns void
language sql security definer set search_path = public as $$
  update public.pairings set closed = true where owner = auth.uid();
$$;

-- ---------- Who may call what ----------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.create_pairing(), public.pairing_status(text), public.pairing_world(text),
  public.pairing_save(text, jsonb), public.pairing_close(text) to anon, authenticated;
grant execute on function public.claim_pairing(text), public.my_profile(), public.save_pad_cfg(jsonb), public.my_world(),
  public.save_my_world(jsonb), public.import_my_world(jsonb), public.close_my_pairings() to authenticated;
