-- Apply after 0008. Invitations do not grant access until accepted.
create table qubits_review.invites(
 id uuid primary key default gen_random_uuid(),
 email text unique not null,
 kind text not null check(kind in ('analyst','reviewer')),
 issuer uuid not null references auth.users(id) on delete cascade,
 expires timestamptz not null default now()+interval '7 days'
);
alter table qubits_review.invites enable row level security;
revoke all on qubits_review.invites from public,anon,authenticated;
create table public.lab_team_events(
 id bigint generated always as identity primary key,
 happened timestamptz not null default clock_timestamp(),
 actor uuid, subject text not null, action text not null
);
alter table public.lab_team_events enable row level security;
revoke all on public.lab_team_events from public,anon,authenticated;
grant select on public.lab_team_events to authenticated;
create policy team_admin_log on public.lab_team_events for select to authenticated
 using(exists(select 1 from public.lab_members where user_id=(select auth.uid()) and role='admin'));
alter publication supabase_realtime add table public.lab_team_events;

-- Cover changes made through the existing Approvals page as well.
create function qubits_review.record_member() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.role=new.role then return new; end if;
 insert into public.lab_team_events(actor,subject,action)
 values(auth.uid(),coalesce(new.user_id,old.user_id)::text,
 coalesce(old.role,'new')||' → '||coalesce(new.role,'removed'));
 if tg_op='UPDATE' and old.role='admin' then
   delete from qubits_review.invites where issuer=old.user_id;
 end if;
 if tg_op<>'DELETE' then
   delete from qubits_review.invites where email=(select lower(email) from auth.users where id=new.user_id);
 end if;
 return null;
end $$;
revoke all on function qubits_review.record_member() from public,anon,authenticated;
create trigger team_member_history after insert or update or delete on public.lab_members
 for each row execute function qubits_review.record_member();

create function qubits_review.team(op text,target uuid,address text,level text,expected text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 who uuid:=auth.uid(); myrole text; verified text; dest text:=lower(btrim(address));
 ticket qubits_review.invites%rowtype;
begin
 if who is null then raise exception 'Sign in required'; end if;
 if op<>'list' then perform pg_advisory_xact_lock(7142993); end if;
 select role into myrole from public.lab_members where user_id=who for share;
 select lower(email) into verified from auth.users where id=who and email_confirmed_at is not null and deleted_at is null;
 if op='list' then
   return jsonb_build_object('role',coalesce(myrole,'private'),
    'invites',coalesce((select jsonb_agg(to_jsonb(i) order by i.expires) from qubits_review.invites i
      where myrole='admin' or (myrole is null and i.email=verified and i.expires>now())),'[]'::jsonb),
    'members',case when myrole='admin' then (select jsonb_agg(jsonb_build_object(
      'id',m.user_id,'role',m.role,'name',p.display_name,'job',p.job_title,'org',p.organization,
      'email',u.email,'started',(select count(*) from public.run_reviews r where r.reviewer_id=m.user_id and state='under review'),'pending',(select count(*) from public.run_reviews r where r.reviewer_id=m.user_id and decided_at is null)
    ) order by p.display_name,m.user_id) from public.lab_members m join auth.users u on u.id=m.user_id
    left join public.profiles p on p.id=m.user_id) else '[]'::jsonb end,
    'events',case when myrole='admin' then coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc)
      from (select * from public.lab_team_events order by id desc limit 100) e),'[]'::jsonb) else '[]'::jsonb end);
 elsif op='accept' and myrole is null then
   select * into ticket from qubits_review.invites where id=target and email=verified and expires>now()
     and issuer<>who for update;
   if not found or not exists(select 1 from public.lab_members where user_id=ticket.issuer and role='admin')
     then raise exception 'Invitation unavailable'; end if;
   insert into public.lab_members values(who,ticket.kind);
   insert into public.lab_team_events(actor,subject,action) values(who,verified,'Accepted invitation');
 elsif myrole is distinct from 'admin' then raise exception 'Admin required';
 elsif op='invite' and level in ('analyst','reviewer') then
   if dest is null or length(dest)>254 or dest !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
     or exists(select 1 from public.lab_members m join auth.users u on u.id=m.user_id where lower(u.email)=dest)
     then raise exception 'Invalid address or existing member'; end if;
   delete from qubits_review.invites where email=dest and expires<=now();
   insert into qubits_review.invites(email,kind,issuer) values(dest,level,who);
   insert into public.lab_team_events(actor,subject,action) values(who,dest,'Invited as '||level);
 elsif op='cancel' then
   delete from qubits_review.invites where id=target returning * into ticket;
   if not found then raise exception 'Invitation unavailable'; end if;
   insert into public.lab_team_events(actor,subject,action) values(who,ticket.email,'Cancelled invitation');
 elsif op='role' and target<>who and level in ('admin','analyst','reviewer','inactive') then
   update public.lab_members set role=level where user_id=target and role=expected and role<>level;
   if not found then raise exception 'Member changed'; end if;
 else raise exception 'Not allowed'; end if;
 return 'true'::jsonb;
end $$;
revoke all on function qubits_review.team(text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function qubits_review.team(text,uuid,text,text,text) to authenticated;
create function public.lab_team(op text,target uuid default null,address text default null,level text default null,expected text default null)
returns jsonb language sql security invoker set search_path='' as $$
 select qubits_review.team(op,target,address,level,expected)
$$;
revoke all on function public.lab_team(text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.lab_team(text,uuid,text,text,text) to authenticated;
