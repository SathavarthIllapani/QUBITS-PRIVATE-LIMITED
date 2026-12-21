create table public.calculation_runs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  analyst_name text not null,
  sample_id text not null check (length(btrim(sample_id)) between 1 and 100),
  batch_number text check (length(btrim(batch_number)) between 1 and 100),
  calculator_id text not null,
  method_title text not null,
  method_reference text not null,
  formula text,
  inputs jsonb not null check (jsonb_typeof(inputs) = 'object'),
  outputs jsonb not null check (jsonb_typeof(outputs) = 'object' and outputs <> '{}'::jsonb),
  verdicts jsonb not null check (jsonb_typeof(verdicts) = 'array')
);
create index calculation_runs_owner_date on public.calculation_runs (user_id,created_at desc);
alter table public.calculation_runs enable row level security;
revoke all on public.calculation_runs from public, anon, authenticated;
grant select on public.calculation_runs to authenticated;
grant select, insert on public.calculation_runs to service_role;
create policy read_own_calculations on public.calculation_runs for select to authenticated
  using ((select auth.uid()) = user_id);
do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.calculation_runs;
  end if;
end $$;
