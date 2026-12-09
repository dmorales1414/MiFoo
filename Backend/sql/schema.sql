-- MiFoo schema. Paste the WHOLE file into Supabase dashboard -> SQL Editor -> Run.
-- It is safe to run again at any time: it only adds what is missing and refreshes
-- the signup trigger, so you can re-run it after every update to this file.
--
-- Users live in Supabase Auth (auth.users); our tables only reference them.

-- ---------------------------------------------------------------------------
-- items: what is in the user's kitchen
-- ---------------------------------------------------------------------------
create table if not exists public.items (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  item_name       text not null check (char_length(item_name) between 1 and 200),
  category        text not null check (category in ('packaged', 'produce', 'home_cooked', 'street_food')),
  expiration_date date,                       -- nullable: produce, home cooked and street food are tracked by storage time
  date_added      timestamptz not null default now(),
  quantity        integer not null default 1 check (quantity >= 1),
  constraint packaged_needs_expiration
    check (category <> 'packaged' or expiration_date is not null)
);
create index if not exists items_user_id_idx on public.items (user_id);

-- Added with the Pantry tab. "alter ... if not exists" makes this safe on a database that
-- already has an items table: old rows get location 'pantry' and no classification.
--   location:       where it is kept (Fridge / Freezer / Pantry tabs in the app)
--   classification: free text such as "Ice Cream" or "Produce" (shown on the Item Info screen)
alter table public.items add column if not exists location text not null default 'pantry';
alter table public.items add column if not exists classification text;

-- Produce, Home Cooked and Street Food never expire: the app tracks how long they have been stored
-- (a reminder every week for produce, every day for the other two). So the category check must allow
-- the two new kinds, and any leftover date on those rows is cleared. Safe to run again.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.items'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%category%' and pg_get_constraintdef(oid) like '%street_food%'
  ) then
    alter table public.items drop constraint if exists items_category_check;
    alter table public.items
      add constraint items_category_check
      check (category in ('packaged', 'produce', 'home_cooked', 'street_food'));
  end if;
end $$;
update public.items set expiration_date = null
  where category in ('produce', 'home_cooked', 'street_food') and expiration_date is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'items_location_check') then
    alter table public.items
      add constraint items_location_check check (location in ('fridge', 'freezer', 'pantry'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'items_classification_check') then
    alter table public.items
      add constraint items_classification_check
      check (classification is null or char_length(classification) between 1 and 60);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- recipes ("Meals"): each user's own recipes.
-- The first version of this file made recipes with no owner and ingredients that pointed at
-- items. Those tables were never used by the app, so if the old shape is found it is dropped
-- and rebuilt below (this only happens once; recipes you create later are never touched).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'public' and table_name = 'recipes')
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'recipes' and column_name = 'steps') then
    drop table if exists public.recipe_ingredients;
    drop table if exists public.recipes;
  end if;
end $$;

create table if not exists public.recipes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  image_url   text,                                   -- public URL in the recipe-photos bucket
  steps       text[] not null default '{}' check (cardinality(steps) between 1 and 60),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists recipes_user_id_idx on public.recipes (user_id);

-- One row per ingredient line ("2 tbsp olive oil"). Ingredients are matched to the user's
-- items BY NAME when recipes are shown (see backend/app/services/pantry.py), not by id:
-- items get used up and re-bought, and a recipe should not break when that happens.
create table if not exists public.recipe_ingredients (
  id         uuid primary key default gen_random_uuid(),
  recipe_id  uuid not null references public.recipes(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 100),
  quantity   numeric(10,2) not null check (quantity > 0),
  unit       text check (unit is null or char_length(unit) <= 20),
  position   integer not null default 0
);
create index if not exists recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id);

-- Added with the Shared Meals feature.
--   overview: prep_minutes, cook_minutes, servings (text, so "5 - 8" works), calories_per_serving
--             (all optional)
--   is_shared / shared_at: the owner shared this meal on the Shared Meals tab
-- Old recipes get no overview and is_shared = false, so nothing changes for them.
alter table public.recipes add column if not exists prep_minutes integer;
alter table public.recipes add column if not exists cook_minutes integer;
alter table public.recipes add column if not exists servings text;
alter table public.recipes add column if not exists calories_per_serving integer;
alter table public.recipes add column if not exists is_shared boolean not null default false;
alter table public.recipes add column if not exists shared_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'recipes_overview_check') then
    alter table public.recipes
      add constraint recipes_overview_check check (
        (prep_minutes is null or prep_minutes between 0 and 14400)
        and (cook_minutes is null or cook_minutes between 0 and 14400)
        and (servings is null or char_length(servings) between 1 and 20)
        and (calories_per_serving is null or calories_per_serving between 0 and 10000)
      );
  end if;
end $$;

-- The Shared Meals feed lists shared meals newest first.
create index if not exists recipes_shared_idx on public.recipes (shared_at desc) where is_shared;

-- A user saving someone else's shared meal. It is only a REFERENCE (no copy of the recipe):
-- if the owner unshares the meal it disappears from the saver's list (the row stays, so it
-- comes back if the owner shares it again); if the owner deletes it, the row goes with it.
create table if not exists public.saved_recipes (
  user_id    uuid not null references auth.users(id) on delete cascade,
  recipe_id  uuid not null references public.recipes(id) on delete cascade,
  saved_at   timestamptz not null default now(),
  primary key (user_id, recipe_id)
);
create index if not exists saved_recipes_recipe_idx on public.saved_recipes (recipe_id);

-- When the saver last looked at the saved meal. If the owner edits the meal after this
-- (recipes.updated_at is later), the saver gets a "this meal was updated" notification.
-- Existing rows start at now(), so nothing old shows up as new.
alter table public.saved_recipes add column if not exists seen_at timestamptz not null default now();

-- Recipe photos. Public bucket (the app shows them with a plain image URL); file names
-- contain the user id and a random part. Only the backend uploads, with the secret key.
insert into storage.buckets (id, name, public)
values ('recipe-photos', 'recipe-photos', true)
on conflict (id) do update set public = true;

-- ---------------------------------------------------------------------------
-- profiles: PUBLIC info about a user (safe to show on a social page).
-- One row per auth user, created automatically at signup (trigger below).
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  username     text unique check (username ~ '^[A-Za-z0-9_]{3,30}$'),
  display_name text check (char_length(display_name) <= 60),
  avatar_url   text,
  created_at   timestamptz not null default now()
);

-- "Daniel" and "daniel" must not both exist (the plain UNIQUE above is case-sensitive).
create unique index if not exists profiles_username_lower_key
  on public.profiles (lower(username));

-- ---------------------------------------------------------------------------
-- profile_private: the user's PRIVATE account details. Never shown to other
-- users, and the app cannot read it directly: only our backend can (secret key).
--   email: a copy of the login email, so the backend can find it from a username
--   phone, push_notifications_enabled: settings shown on the Profile screen
-- ---------------------------------------------------------------------------
create table if not exists public.profile_private (
  id                          uuid primary key references auth.users(id) on delete cascade,
  email                       text,
  phone                       text check (phone is null or char_length(phone) between 7 and 20),
  -- NULL = never asked. The app asks once after the user has added food, then stores true / false.
  push_notifications_enabled  boolean
);

-- Existing databases: reminders are now opt-in. Allow NULL and make new accounts start unasked.
-- (People who already have it on keep it on. Run this once; it is safe to run again.)
alter table public.profile_private alter column push_notifications_enabled drop not null;
alter table public.profile_private alter column push_notifications_enabled drop default;

-- ---------------------------------------------------------------------------
-- Row Level Security: on for every table, so the publishable key can never read
-- anyone's data by itself.
-- ---------------------------------------------------------------------------
alter table public.items              enable row level security;
alter table public.recipes            enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.saved_recipes      enable row level security;  -- and NO policies: backend only
alter table public.profiles           enable row level security;
alter table public.profile_private    enable row level security;  -- and NO policies: backend only

-- profiles: any signed-in user may read profiles (social page); users edit only their own.
drop policy if exists "profiles readable by signed-in users" on public.profiles;
create policy "profiles readable by signed-in users"
  on public.profiles for select to authenticated using (true);

drop policy if exists "users update own profile" on public.profiles;
create policy "users update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

-- Table privileges. The backend's secret key uses the service_role Postgres role:
-- it skips RLS but still needs privileges.
grant all on public.items, public.recipes, public.recipe_ingredients, public.saved_recipes,
             public.profiles, public.profile_private to service_role;
grant select, update on public.profiles to authenticated;
revoke all on public.profile_private from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Signup trigger: when a user is created, build their profile rows.
-- The backend passes username and display_name as signup metadata.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'username', ''),
    nullif(new.raw_user_meta_data ->> 'display_name', '')
  )
  on conflict (id) do nothing;

  insert into public.profile_private (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep the email copy in step if a user's login email ever changes.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.profile_private set email = new.email where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- Backfill: rows for accounts that already exist (for example one made by hand in the dashboard).
insert into public.profiles (id) select id from auth.users on conflict do nothing;
insert into public.profile_private (id, email)
  select id, email from auth.users on conflict do nothing;
