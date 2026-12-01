-- Esegui questo script nel SQL Editor del tuo progetto Supabase.
create table if not exists public.workflow_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{"cases":[],"minutes":[],"turn":null,"settings":{"reminders":[7,3,1,0]}}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.workflow_data enable row level security;
drop policy if exists "Personal user can read own workflow" on public.workflow_data;
create policy "Personal user can read own workflow" on public.workflow_data
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Personal user can insert own workflow" on public.workflow_data;
create policy "Personal user can insert own workflow" on public.workflow_data
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Personal user can update own workflow" on public.workflow_data;
create policy "Personal user can update own workflow" on public.workflow_data
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
