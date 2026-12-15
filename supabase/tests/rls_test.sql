-- Row-level security checks. Run after the migration and seed (see README "Backend").
\set ON_ERROR_STOP on
grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on public.meal_logs, public.readings, public.favourites, public.profiles, public.product_submissions to authenticated;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to authenticated, service_role;

insert into auth.users values ('11111111-1111-1111-1111-111111111111', 'a@example.com'), ('22222222-2222-2222-2222-222222222222', 'b@example.com');
select count(*) = 2 as profiles_created from public.profiles;

-- user A writes their own data
set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.meal_logs (eaten_at, meal, food_ids) values ('2026-12-15 13:00+05:30', 'Lunch', '{P001,P070}');
insert into public.readings (taken_at, mg_dl, context) values ('2026-12-15 12:50+05:30', 110, 'Before meal'), ('2026-12-15 15:00+05:30', 172, '2 hours after meal');
insert into public.favourites (food_id) values ('P003');
select count(*) = 1 as a_sees_own_meal from public.meal_logs;
select rise = 62 as spike_map_works from public.my_meal_responses;
select food_id = 'P001' and avg_rise = 62 as food_spikes_work from public.my_food_spikes order by food_id limit 1;

-- user B cannot see or change A's data
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) = 0 as b_cannot_see_a from public.meal_logs;
select count(*) = 0 as b_cannot_see_a_readings from public.readings;
update public.readings set mg_dl = 90; -- affects 0 rows
do $$ begin
  insert into public.meal_logs (user_id, eaten_at, meal) values ('11111111-1111-1111-1111-111111111111', now(), 'Lunch');
  raise exception 'B was able to write a meal as A';
exception when insufficient_privilege then raise notice 'ok: B blocked from writing as A'; end $$;

-- everyone reads foods; nobody but the service role writes products
set role anon;
select count(*) = 354 as anon_reads_foods from public.foods;
do $$ begin
  insert into public.products (barcode, source) values ('8901234567890', 'user');
  raise exception 'anon wrote a product';
exception when insufficient_privilege then raise notice 'ok: anon blocked from products'; end $$;
reset role;
select mg_dl = 172 as a_data_untouched from public.readings where context = '2 hours after meal';
