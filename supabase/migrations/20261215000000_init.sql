-- Thali Sense: initial schema.
-- Public reference data (foods, products) is readable by everyone.
-- Personal data (logs, readings, favourites, profile) is readable and writable only by its owner (row-level security).

create extension if not exists pg_trgm;

-- ---------- reference data ----------

create table public.foods (
  id          text primary key,                     -- P001, B023 ... from data/foods.json
  name        text not null,
  tier        smallint not null check (tier between 1 and 5),
  type        text not null,
  cuisine     text,
  why         text,
  todo        text,
  swap_text   text,
  best        boolean not null default false,
  role        text not null,
  swaps       text[] not null default '{}',
  aliases     text[] not null default '{}',          -- other names people type (Hindi, regional)
  updated_at  timestamptz not null default now()
);
create index foods_name_trgm on public.foods using gin (name gin_trgm_ops);

create table public.products (
  barcode      text primary key check (barcode ~ '^[0-9]{8,14}$'),
  name         text,
  brand        text,
  quantity     text,
  image_url    text,
  liquid       boolean not null default false,
  nutriments   jsonb not null default '{}'::jsonb,  -- per 100 g/ml: carbs, sugars, fibre, protein, fat, satfat, salt
  ingredients  text,
  serving_g    numeric,
  nova_group   smallint,
  nutriscore   text,
  categories   text[] not null default '{}',
  tier         smallint check (tier between 1 and 5),
  reasons      jsonb not null default '[]'::jsonb,
  source       text not null check (source in ('off', 'user', 'admin')),
  verified     boolean not null default false,
  fetched_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- user-submitted products wait here until an admin approves them
create table public.product_submissions (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade default auth.uid(),
  barcode      text not null check (barcode ~ '^[0-9]{8,14}$'),
  name         text not null check (char_length(name) between 1 and 200),
  brand        text check (char_length(brand) <= 200),
  liquid       boolean not null default false,
  nutriments   jsonb not null,
  ingredients  text check (char_length(ingredients) <= 5000),
  serving_g    numeric check (serving_g > 0 and serving_g < 5000),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at   timestamptz not null default now()
);
create index product_submissions_status on public.product_submissions (status, created_at);

-- ---------- personal data ----------

create table public.profiles (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  display_name    text check (char_length(display_name) <= 80),
  unit            text not null default 'mg' check (unit in ('mg', 'mmol')),
  language        text not null default 'en',
  hypo_risk_meds  boolean not null default false,   -- insulin or sulfonylureas: show low-sugar guidance more prominently
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.meal_logs (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade default auth.uid(),
  eaten_at    timestamptz not null,
  meal        text not null check (meal in ('Breakfast', 'Lunch', 'Snack', 'Dinner')),
  food_ids    text[] not null default '{}',
  barcodes    text[] not null default '{}',
  plate_score smallint check (plate_score between 0 and 100),
  created_at  timestamptz not null default now(),
  unique (user_id, eaten_at)                      -- the app syncs by timestamp, so re-sending is safe
);

create table public.readings (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade default auth.uid(),
  taken_at    timestamptz not null,
  mg_dl       smallint not null check (mg_dl between 20 and 600),
  context     text not null check (context in ('Fasting', 'Before meal', '2 hours after meal', 'Bedtime', 'Random')),
  created_at  timestamptz not null default now(),
  unique (user_id, taken_at)
);

create table public.favourites (
  user_id     uuid not null references auth.users (id) on delete cascade default auth.uid(),
  food_id     text not null references public.foods (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, food_id)
);

-- rate limiting for paid endpoints (label reading)
create table public.usage_events (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null,
  created_at  timestamptz not null default now()
);
create index usage_events_user_kind_time on public.usage_events (user_id, kind, created_at desc);

-- ---------- triggers ----------

create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger foods_touch before update on public.foods for each row execute function public.touch_updated_at();
create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- every new account gets a profile row
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- row-level security ----------

alter table public.foods               enable row level security;
alter table public.products            enable row level security;
alter table public.product_submissions enable row level security;
alter table public.profiles            enable row level security;
alter table public.meal_logs           enable row level security;
alter table public.readings            enable row level security;
alter table public.favourites          enable row level security;
alter table public.usage_events        enable row level security;

-- reference data: everyone reads; only the service role (edge functions, admins) writes
create policy "foods are public"    on public.foods    for select using (true);
create policy "products are public" on public.products for select using (true);

-- submissions: a signed-in user can create and see their own
create policy "submit own"      on public.product_submissions for insert to authenticated with check (user_id = (select auth.uid()));
create policy "read own submissions" on public.product_submissions for select to authenticated using (user_id = (select auth.uid()));

-- personal tables: owner only, for every operation
create policy "own profile" on public.profiles   for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own meals"   on public.meal_logs  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own readings" on public.readings  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own favourites" on public.favourites for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- usage_events: no policies, so only the service role can touch it

-- ---------- helpers for the app ----------

-- "Personal spike map": average rise after meals, by food, for the signed-in user.
-- Pairs each meal with the first '2 hours after meal' reading 60-180 minutes later
-- and the latest 'Before meal' or 'Fasting' reading in the 3 hours before.
create view public.my_meal_responses with (security_invoker = true) as
select m.id as meal_id, m.eaten_at, m.meal, m.food_ids,
       pre.mg_dl as before_mg, post.mg_dl as after_mg, post.mg_dl - pre.mg_dl as rise
from public.meal_logs m
join lateral (
  select r.mg_dl from public.readings r
  where r.user_id = m.user_id and r.context in ('Before meal', 'Fasting')
    and r.taken_at between m.eaten_at - interval '3 hours' and m.eaten_at
  order by r.taken_at desc limit 1) pre on true
join lateral (
  select r.mg_dl from public.readings r
  where r.user_id = m.user_id and r.context = '2 hours after meal'
    and r.taken_at between m.eaten_at + interval '60 minutes' and m.eaten_at + interval '180 minutes'
  order by r.taken_at asc limit 1) post on true;

create view public.my_food_spikes with (security_invoker = true) as
select f as food_id, count(*) as meals, round(avg(rise)) as avg_rise
from public.my_meal_responses, unnest(food_ids) as f
group by f;

grant select on public.my_meal_responses, public.my_food_spikes to authenticated;

-- ---------- admin ----------

-- Approve a user submission: copies it into products (graded on the next lookup) and marks it approved.
-- Run from the SQL editor or with the service role; nobody else can call it.
create function public.approve_submission(sub_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.product_submissions;
begin
  select * into s from public.product_submissions where id = sub_id and status = 'pending' for update;
  if not found then raise exception 'No pending submission %', sub_id; end if;
  insert into public.products (barcode, name, brand, liquid, nutriments, ingredients, serving_g, source, verified, tier)
  values (s.barcode, s.name, s.brand, s.liquid, s.nutriments, s.ingredients, s.serving_g, 'user', true, null)
  on conflict (barcode) do update set name = excluded.name, brand = excluded.brand, liquid = excluded.liquid, nutriments = excluded.nutriments,
    ingredients = excluded.ingredients, serving_g = excluded.serving_g, source = 'user', verified = true, tier = null;
  update public.product_submissions set status = 'approved' where id = sub_id;
end $$;
revoke execute on function public.approve_submission(bigint) from public, anon, authenticated;
