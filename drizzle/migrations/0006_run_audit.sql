-- One immutable successor per snapshot. A review always belongs to its exact version.
alter table public.calculation_runs
  add column previous_run uuid unique references public.calculation_runs(id),
  add column revision_reason text,
  add constraint revision_pair check (
    (previous_run is null and revision_reason is null) or
    (previous_run is not null and previous_run<>id and revision_reason is not null
     and length(revision_reason) between 1 and 1000 and revision_reason ~ '[^[:space:]]'));

create table public.run_audit (
  event_id bigint generated always as identity primary key,
  run_id uuid not null references public.calculation_runs(id) on delete cascade,
  owner_id uuid not null,
  actor_id uuid not null,
  kind text not null check(kind in ('saved','revised','submitted','under review','approved','rejected')),
  occurred_at timestamptz not null,
  detail text,
  unique(run_id,kind)
);
alter table public.run_audit enable row level security;
revoke all on public.run_audit from public,anon,authenticated,service_role;
grant select on public.run_audit to authenticated;
create index audit_owner_run on public.run_audit(owner_id,run_id);
create policy audit_owner on public.run_audit for select to authenticated
  using (owner_id=(select auth.uid()));

create function qubits_review.log_run_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='calculation_runs' then
    if new.previous_run is not null and not exists (
      select 1 from public.calculation_runs p where p.id=new.previous_run
        and p.user_id=new.user_id and p.calculator_id=new.calculator_id
        and p.sample_id=new.sample_id and p.batch_number is not distinct from new.batch_number
        and p.inputs is distinct from new.inputs
        and p.id<>new.id
        and exists(select 1 from public.run_audit a where a.run_id=p.id and a.kind in ('saved','revised'))
    ) then raise exception 'Revision must change inputs on the same owned sample and method'; end if;
    insert into public.run_audit(run_id,owner_id,actor_id,kind,occurred_at,detail)
    values(new.id,new.user_id,new.user_id,case when new.previous_run is null then 'saved' else 'revised' end,
      new.created_at,new.revision_reason);
  else
    insert into public.run_audit(run_id,owner_id,actor_id,kind,occurred_at,detail)
    values(new.run_id,new.author_id,case when new.state='submitted' then new.author_id else new.reviewer_id end,
      new.state,coalesce(new.decided_at,new.started_at,new.submitted_at),
      case when new.state='submitted' then 'Assigned to '||new.reviewer_id else new.comment end);
  end if;
  return new;
end $$;
revoke all on function qubits_review.log_run_event() from public,anon,authenticated;
create trigger log_run after insert on public.calculation_runs for each row execute function qubits_review.log_run_event();
create trigger log_review after insert or update of state on public.run_reviews for each row execute function qubits_review.log_run_event();

insert into public.run_audit(run_id,owner_id,actor_id,kind,occurred_at)
 select id,user_id,user_id,'saved',created_at from public.calculation_runs;
insert into public.run_audit(run_id,owner_id,actor_id,kind,occurred_at,detail)
 select run_id,author_id,author_id,'submitted',submitted_at,'Assigned to '||reviewer_id from public.run_reviews
 union all select run_id,author_id,reviewer_id,'under review',started_at,null from public.run_reviews where started_at is not null
 union all select run_id,author_id,reviewer_id,state,decided_at,comment from public.run_reviews where decided_at is not null
 order by 5;

create function public.run_timeline(selected_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  with recursive ancestors as (
    select id,previous_run from public.calculation_runs where id=selected_id
    union all
    select p.id,p.previous_run from public.calculation_runs p join ancestors a on p.id=a.previous_run
  ), chain(id,version) as (
    select id,1 from ancestors where previous_run is null
    union all
    select c.id,ch.version+1 from public.calculation_runs c join chain ch on ch.id=c.previous_run
  )
  select coalesce(jsonb_agg(jsonb_build_object('run',to_jsonb(r),'events',
    (select jsonb_agg(to_jsonb(e) order by e.event_id) from public.run_audit e where e.run_id=r.id))
    order by chain.version),'[]'::jsonb)
  from chain join public.calculation_runs r on r.id=chain.id;
$$;
revoke all on function public.run_timeline(uuid) from public,anon,authenticated;
grant execute on function public.run_timeline(uuid) to authenticated;
alter publication supabase_realtime add table public.run_audit;
