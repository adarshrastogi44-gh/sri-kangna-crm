-- Sri Kangna CRM: pieces in the jewellery box going on rent + customisation note
-- Run once in Supabase → SQL Editor → New query → paste → Run. Safe to run again.
alter table public.rentals add column if not exists pieces integer;
alter table public.rentals add column if not exists piece_list text;
alter table public.rentals add column if not exists custom_note text;
