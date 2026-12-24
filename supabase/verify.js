// Checks the database file in a throwaway Postgres (PGlite), without touching any Supabase project.
//   npm i @electric-sql/pglite --prefix <some temp folder>
//   node supabase/verify.js <that folder>
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const dir = path.resolve(process.argv[2] || '.');
  const { PGlite } = await import('file:///' + path.join(dir, 'node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'));
  const db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create role anon nologin; create role authenticated nologin;
    grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
  `);
  await db.exec(fs.readFileSync(path.join(__dirname, 'migrations/0001_islemates.sql'), 'utf8'));

  let n = 0;
  const as = async (role, uid) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid || ''}', false); set role ${role}`); };
  const call = async (sql, params) => (await db.query(sql, params)).rows[0];
  const fails = async (sql, params, re) => { try { await db.query(sql, params); } catch (e) { assert.match(e.message, re, sql); return; } assert.fail('should have failed: ' + sql); };
  const ok = (name) => console.log('ok', ++n, name);

  // Sign-up makes a profile and an empty world.
  await db.exec('reset role');
  const a = (await call(`insert into auth.users (raw_user_meta_data) values ('{"name":"Ayo"}') returning id`)).id;
  const b = (await call(`insert into auth.users (raw_user_meta_data) values ('{"name":"Ayo"}') returning id`)).id;
  const names = (await db.query('select name from public.profiles order by created_at')).rows.map((r) => r.name);
  assert.equal(names[0], 'Ayo'); assert.notEqual(names[1], 'Ayo'); ok('profiles are made, names stay unique');
  assert.equal((await db.query('select count(*)::int c from public.worlds')).rows[0].c, 2); ok('each player has a world');

  // Closed tables.
  await as('anon');
  await fails('select * from public.profiles', [], /permission denied/); ok('anon cannot read profiles');
  await as('authenticated', a);
  await fails(`update public.worlds set snapshot = '{}'`, [], /permission denied/); ok('players cannot write worlds directly');
  assert.equal((await db.query('select count(*)::int c from public.worlds')).rows[0].c, 1); ok('a player only sees their own world');

  // Pairing.
  await as('anon');
  const pr = (await call('select public.create_pairing() p')).p;
  assert.match(pr.code, /^[A-HJKMNP-Z2-9]{6}$/); ok('a pairing code is made');
  assert.equal((await call('select public.pairing_status($1) s', [pr.secret])).s.state, 'waiting'); ok('it waits');
  await fails('select public.pairing_world($1)', [pr.secret], /no longer paired/); ok('an unclaimed screen cannot read a world');
  await as('authenticated', a);
  await fails(`select public.claim_pairing('ZZZZZZ')`, [], /not valid/); ok('a wrong code is refused');
  const claim = (await call('select public.claim_pairing($1) c', [pr.code.toLowerCase()])).c;
  assert.equal(claim.secret, pr.secret); assert.equal(claim.name, 'Ayo'); ok('a phone claims the code');
  await fails('select public.claim_pairing($1)', [pr.code], /not valid/); ok('a code works once');
  await as('anon');
  assert.equal((await call('select public.pairing_status($1) s', [pr.secret])).s.state, 'claimed'); ok('the screen sees it claimed');
  const w0 = (await call('select public.pairing_world($1) w', [pr.secret])).w; assert.equal(w0.snapshot, null); ok('the screen loads the island');

  const snap = (o = {}) => JSON.stringify({ v: 1, game: 'outpost', seed: 7, time: 100, stock: { wood: 50 }, clan: { a: {}, b: {} }, chars: { p1: { inv: { wood: 5 } } }, builds: [[1, 'base', 20, 1, 0, 0, 0, 0]], ...o });
  const save = async (o) => (await call('select public.pairing_save($1, $2::jsonb) r', [pr.secret, snap(o)])).r;
  await save(); ok('the screen saves a world');
  const back = async () => { await as('postgres'); await db.exec(`reset role; update public.worlds set saved_at = now() - interval '60 seconds'`); await as('anon'); };
  await fails('select public.pairing_save($1, $2::jsonb)', [pr.secret, snap()], /too fast/); ok('saving every second is refused');
  await back();
  await save({ time: 130, stock: { wood: 400 } }); ok('honest growth is saved');
  await back();
  await fails('select public.pairing_save($1, $2::jsonb)', [pr.secret, snap({ time: 160, stock: { wood: 900000 } })], /refused/); ok('a million wood is refused');
  await fails('select public.pairing_save($1, $2::jsonb)', [pr.secret, snap({ time: 160, stock: { wood: 5000 } })], /grew faster|young/); ok('a sudden jump is refused');
  await fails('select public.pairing_save($1, $2::jsonb)', [pr.secret, snap({ time: 99999 })], /faster than real time/); ok('a jump in the clock is refused');
  await fails('select public.pairing_save($1, $2::jsonb)', [pr.secret, snap({ time: 90 })], /backwards/); ok('going back in time is refused');
  const many = Array.from({ length: 3000 }, (_, i) => [i + 2, 'wall', 8, 1, 0, 0, 0, 0]);
  await fails('select public.pairing_save($1, $2::jsonb)', [pr.secret, snap({ time: 140, builds: many })], /buildings/i); ok('a thousand buildings at once are refused');
  await fails('select public.pairing_save($1, $2::jsonb)', [pr.secret, '{"v":1,"game":"other"}'], /Unknown/); ok('another game is refused');
  await save({ time: 140, seed: 9999 }); ok('a brand new island may replace the old one');
  await db.exec('reset role'); const back2 = (await call('select count(*)::int c from public.worlds where backup is not null')); ok('backup column is there ' + back2.c);

  await back();
  // Chest contents count too.
  await fails('select public.pairing_save($1, $2::jsonb)', [pr.secret, snap({ time: 140, builds: [[1, 'base', 20, 1, 0, { k: 'chest', hp: 8, inv: { wood: 999999 } }, 0, 0]] })], /resources|grew/); ok('a stuffed chest is counted');

  // Import path.
  await as('authenticated', b);
  await call('select public.import_my_world($1::jsonb) r', [snap({ time: 500, stock: { wood: 3000 } })]); ok('an offline world can be imported');
  await fails('select public.import_my_world($1::jsonb)', [snap({ time: 500 })], /this week/); ok('only once a week');
  await db.exec('reset role'); const c3 = (await call(`insert into auth.users (raw_user_meta_data) values ('{"name":"Cee"}') returning id`)).id; await as('authenticated', c3);
  await fails('select public.import_my_world($1::jsonb)', [snap({ time: 5, stock: { wood: 99999 } })], /young/); ok('import still has to look plausible');

  // Pad layout and ending a pairing.
  await call(`select public.save_pad_cfg('{"A":{"x":0.5}}'::jsonb)`); assert.equal((await call('select public.my_profile() p')).p.pad_cfg.A.x, 0.5); ok('pad layout is kept');
  await as('anon');
  await call('select public.pairing_close($1)', [pr.secret]);
  await fails('select public.pairing_world($1)', [pr.secret], /no longer paired/); ok('closing a pairing cuts the screen off');
  console.log('\nall', n, 'checks passed');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
