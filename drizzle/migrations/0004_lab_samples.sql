create table public.lab_samples (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  sample_id text not null check (sample_id=btrim(sample_id) and length(sample_id) between 1 and 100),
  batch_number text check (batch_number=btrim(batch_number) and length(batch_number) between 1 and 100),
  material text not null check (length(btrim(material)) between 1 and 160),
  manufactured_on date,
  expires_on date,
  status text not null default 'Registered' check (status in ('Registered','In progress','Completed','On hold')),
  constraint sample_dates check (expires_on >= manufactured_on),
  constraint sample_identity unique nulls not distinct (user_id,sample_id,batch_number)
);
alter table public.lab_samples enable row level security;
revoke all on public.lab_samples from public, anon, authenticated;
grant select, insert(sample_id,batch_number,material,manufactured_on,expires_on,status),
 update(material,manufactured_on,expires_on,status) on public.lab_samples to authenticated;
create policy samples_read_own on public.lab_samples for select to authenticated
 using ((select auth.uid())=user_id);
create policy samples_create_own on public.lab_samples for insert to authenticated
 with check ((select auth.uid())=user_id);
create policy samples_edit_own on public.lab_samples for update to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
do $$
begin
 if exists (select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
   alter publication supabase_realtime add table public.lab_samples;
 end if;
end $$;
