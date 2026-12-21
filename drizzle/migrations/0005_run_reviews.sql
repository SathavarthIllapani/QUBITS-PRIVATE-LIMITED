-- Single Qubits lab. Bootstrap admins out of band, after verifying identity.
create schema qubits_review;
revoke all on schema qubits_review from public, anon, authenticated;
grant usage on schema qubits_review to authenticated;
create table public.lab_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check(role in ('analyst','reviewer','admin','inactive'))
);
create table public.run_reviews (
  run_id uuid primary key references public.calculation_runs(id) on delete cascade,
  author_id uuid not null,
  reviewer_id uuid not null,
  submitted_at timestamptz not null default now(),
  started_at timestamptz,
  decided_at timestamptz,
  state text not null default 'submitted' check(state in ('submitted','under review','approved','rejected')),
  comment text check(length(comment)<=1500),
  check(author_id<>reviewer_id),
  check((state='submitted')=(started_at is null)),
  check((state in ('approved','rejected'))=(decided_at is not null)),
  check(state<>'rejected' or coalesce(length(trim(comment)),0)>0)
);
create index reviews_author on public.run_reviews(author_id);
create index reviews_assigned on public.run_reviews(reviewer_id);
alter table public.lab_members enable row level security;
alter table public.run_reviews enable row level security;
revoke all on public.lab_members, public.run_reviews from public, anon, authenticated;
grant select on public.lab_members, public.run_reviews to authenticated;
create policy own_membership on public.lab_members for select to authenticated
 using (user_id=(select auth.uid()));
create policy review_participants on public.run_reviews for select to authenticated
 using (author_id=(select auth.uid()) or (reviewer_id=(select auth.uid()) and exists
 (select 1 from public.lab_members where user_id=(select auth.uid()) and role in ('reviewer','admin'))));

create function qubits_review.perform_action(op text, target uuid, person uuid, note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  access_level text;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select role into access_level from public.lab_members where user_id=actor for share;
  if op='list' then
    return jsonb_build_object('role',coalesce(access_level,'private'),
      'members',coalesce((select jsonb_agg(to_jsonb(m) order by m.user_id) from public.lab_members m
        where access_level='admin' or (access_level in ('analyst','reviewer') and m.role in ('reviewer','admin'))),'[]'::jsonb),
      'items',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('run',to_jsonb(c)) order by r.submitted_at desc)
        from public.run_reviews r join public.calculation_runs c on c.id=r.run_id and c.user_id=r.author_id
        where r.author_id=actor or (r.reviewer_id=actor and access_level in ('admin','reviewer'))),'[]'::jsonb));
  elsif op='role' and access_level='admin' and person<>actor and note in ('analyst','reviewer','inactive') then
    insert into public.lab_members(user_id,role) values(person,note)
      on conflict(user_id) do update set role=excluded.role where lab_members.role<>'admin';
    if not found then raise exception 'Protected member'; end if;
  elsif op='submit' and access_level in ('analyst','reviewer','admin') and person<>actor then
    perform 1 from public.lab_members where user_id=person and role in ('reviewer','admin') for share;
    if not found then raise exception 'Reviewer unavailable'; end if;
    insert into public.run_reviews(run_id,author_id,reviewer_id)
      select id,actor,person from public.calculation_runs where id=target and user_id=actor;
    if not found then raise exception 'Unavailable run'; end if;
  elsif op in ('start','approve','reject') and access_level in ('admin','reviewer') then
    if op='reject' and coalesce(note,'') !~ '[^[:space:]]' then raise exception 'Reason required'; end if;
    update public.run_reviews set
      state=case op when 'start' then 'under review' when 'approve' then 'approved' else 'rejected' end,
      started_at=coalesce(started_at,now()),
      decided_at=case when op<>'start' then now() end,
      comment=case when op<>'start' then nullif(trim(note),'') end
    where run_id=target and reviewer_id=actor and author_id<>actor
      and state=case when op='start' then 'submitted' else 'under review' end;
    if not found then raise exception 'Invalid transition'; end if;
  else raise exception 'Not allowed'; end if;
  return 'true'::jsonb;
end $$;
revoke all on function qubits_review.perform_action(text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function qubits_review.perform_action(text,uuid,uuid,text) to authenticated;
create function public.review_action(op text, target uuid default null, person uuid default null, note text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select qubits_review.perform_action(op,target,person,note);
$$;
revoke all on function public.review_action(text,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.review_action(text,uuid,uuid,text) to authenticated;
alter publication supabase_realtime add table public.lab_members, public.run_reviews;
