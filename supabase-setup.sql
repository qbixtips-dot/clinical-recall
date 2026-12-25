-- Clinical Recall: private, per-user revision progress. Safe to rerun.
-- Run in the dedicated Clinical Recall project (mfojrubrkneddbxfwqga).
-- Creates only a private Clinical Recall table; does not modify Auth configuration.
begin;

create table if not exists public.clinical_recall_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  revision bigint not null default 1 check (revision >= 1),
  updated_at timestamptz not null default now()
);

alter table public.clinical_recall_progress enable row level security;
revoke all on table public.clinical_recall_progress from public, anon, authenticated;
grant select, insert, update on table public.clinical_recall_progress to authenticated;

drop policy if exists clinical_recall_read_own on public.clinical_recall_progress;
drop policy if exists clinical_recall_insert_own on public.clinical_recall_progress;
drop policy if exists clinical_recall_update_own on public.clinical_recall_progress;
create policy clinical_recall_read_own on public.clinical_recall_progress
  for select to authenticated using ((select auth.uid()) = user_id);
create policy clinical_recall_insert_own on public.clinical_recall_progress
  for insert to authenticated with check ((select auth.uid()) = user_id and revision = 1);
create policy clinical_recall_update_own on public.clinical_recall_progress
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.clinical_recall_touch_progress()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.revision <> old.revision + 1 then
    raise exception 'Invalid progress revision';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists clinical_recall_touch_progress on public.clinical_recall_progress;
create trigger clinical_recall_touch_progress
  before update on public.clinical_recall_progress
  for each row execute function public.clinical_recall_touch_progress();

commit;
