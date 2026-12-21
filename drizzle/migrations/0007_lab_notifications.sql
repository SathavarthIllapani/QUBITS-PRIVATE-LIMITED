-- Derive the current inbox using the existing caller's row policies.
create table public.lab_notice_reads (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 notice_key text not null check(length(notice_key) between 1 and 128),
 read_at timestamptz not null default now(),
 primary key(user_id,notice_key)
);
alter table public.lab_notice_reads enable row level security;
revoke all on public.lab_notice_reads from public, anon, authenticated;
grant select, insert(notice_key) on public.lab_notice_reads to authenticated;
create policy read_my_receipts on public.lab_notice_reads for select to authenticated
 using(user_id=(select auth.uid()));
create policy record_my_receipts on public.lab_notice_reads for insert to authenticated
 with check(user_id=(select auth.uid()));

create function public.lab_inbox() returns jsonb
language sql stable security invoker set search_path='' as $$
 with clock as (select (now() at time zone 'Asia/Kolkata')::date as today),
 alerts as (
   select r.run_id as id,r.state as kind,
    coalesce(c.sample_id||' · '||c.method_title,'Report '||left(r.run_id::text,8)) as label,
    coalesce(r.decided_at,r.started_at,r.submitted_at) as stamp,null::date as expiry
   from public.run_reviews r left join public.calculation_runs c on c.id=r.run_id
   where (r.reviewer_id=(select auth.uid()) and r.decided_at is null)
      or (r.author_id=(select auth.uid()) and r.decided_at is not null)
   union all
   select s.id,case when expires_on<today then 'expired' when expires_on=today then 'today' else 'soon' end,
     concat_ws(' · ',sample_id,batch_number),null,expires_on
   from public.lab_samples s cross join clock
   where s.user_id=(select auth.uid()) and s.status<>'Completed' and expires_on<=today+30
 ), keyed as (
   select *, id::text||':'||kind||coalesce(':'||to_char(expiry,'YYYY-MM-DD'),'') as key from alerts
 )
 select coalesce(jsonb_agg(jsonb_build_object('key',k.key,'id',k.id,'kind',k.kind,'label',k.label,
    'stamp',k.stamp,'expiry',k.expiry,'read',n.read_at is not null)
    order by n.read_at is not null, k.expiry asc nulls last,k.stamp desc,k.id),'[]'::jsonb)
 from keyed k left join public.lab_notice_reads n on n.user_id=(select auth.uid()) and n.notice_key=k.key;
$$;
revoke all on function public.lab_inbox() from public,anon,authenticated;
grant execute on function public.lab_inbox() to authenticated;
create function public.read_lab_notices(notice_keys text[]) returns void
language sql volatile security invoker set search_path='' as $$
 insert into public.lab_notice_reads(notice_key)
 select item->>'key' from jsonb_array_elements(public.lab_inbox()) item
 where item->>'key'=any(notice_keys)
 on conflict do nothing;
$$;
revoke all on function public.read_lab_notices(text[]) from public,anon,authenticated;
grant execute on function public.read_lab_notices(text[]) to authenticated;
alter publication supabase_realtime add table public.lab_notice_reads;
