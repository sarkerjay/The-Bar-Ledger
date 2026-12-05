-- The Bar Ledger — Supabase schema
-- Run this once in your Supabase project's SQL Editor (left sidebar ->
-- "SQL Editor" -> "New query"), then click "Run".

create table if not exists cocktails (
  id text primary key,
  name text not null,
  glass_type text default '',
  glass_custom text default '',
  ingredients jsonb not null default '[]', -- each entry: {name, amount, unit, isBase, category, alternatives?: [{name, category}], optional?: true}
  instructions text default '',
  garnish text default '',
  notes text default '',
  is_favorite boolean not null default false,
  is_made boolean not null default false,
  variant_of text references cocktails(id) on delete set null,
  variant_note text default '',
  trait_overrides jsonb,
  created_at timestamptz default now()
);

-- If your `cocktails` table already existed before `is_favorite`/`is_made`
-- were added here, running this whole file again won't add the columns on
-- their own (`create table if not exists` is a no-op on an existing
-- table). Run this once by hand in the SQL Editor instead:
--   alter table cocktails add column is_favorite boolean not null default false;
--   alter table cocktails add column is_made boolean not null default false;

-- Same for `variant_of`/`variant_note` (added for cocktail variants — a
-- variant links back to the id of the cocktail it's a variant of; deleting
-- the original sets this to null on its variants rather than deleting them,
-- turning them into standalone cocktails):
--   alter table cocktails add column variant_of text references cocktails(id) on delete set null;
--   alter table cocktails add column variant_note text default '';

-- Same for `trait_overrides` (added for the "What should I drink?" quiz —
-- per-recipe manual corrections to the traits the quiz guesses from the
-- ingredients list; any subset of {base_spirit, flavour, strength, serve,
-- effort}, a key present replaces the guessed value, a missing key keeps
-- it. Left null, every trait is just guessed fresh each time):
--   alter table cocktails add column trait_overrides jsonb;

create table if not exists shelf (
  key text primary key,
  is_stocked boolean not null default false
);

-- Manually-chosen colors for categories (renamed/recolored from the
-- category rail's pencil icon). A category with no row here just keeps
-- its default computed color. Unlike the columns above, this is a brand
-- new table, so on an already-live project you don't need a separate
-- migration statement — running this file again (or just this one
-- `create table if not exists`) is enough, since the table doesn't exist
-- there yet either way:
create table if not exists category_colors (
  key text primary key,
  color text not null
);

-- Note on access: tables created this way are NOT protected by Row Level
-- Security by default (that's a Postgres/Supabase default, not something
-- this script is turning off). Combined with the anon key in config.js,
-- that means anyone who has your Supabase URL and anon key can read and
-- write this data. For a personal cocktail list that's a reasonable
-- trade-off for zero extra setup — nothing sensitive lives here.
--
-- If you'd rather lock it down later (e.g. require Supabase auth), you can
-- enable RLS and add policies scoped to a logged-in user:
--   alter table cocktails enable row level security;
--   alter table shelf enable row level security;
-- ...then add policies restricting access, and add a login step to the app.
-- Ask me if/when you want to do that — it's a bigger change than this file.
