-- Existing completed reviews stay unsigned. Apply once during the UI rollout.
alter table public.run_reviews add column signature_id uuid unique, add column signed_name text;
create table qubits_review.decision_receipts (
 id uuid primary key,
 run_id uuid not null unique references public.run_reviews(run_id) on delete cascade,
 login_id uuid not null unique,
 snapshot jsonb not null
);
alter table qubits_review.decision_receipts enable row level security;
revoke all on qubits_review.decision_receipts from public,anon,authenticated,service_role;

create function qubits_review.require_signature() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.decided_at is not null or (new.decided_at is not null and new.signature_id is null)
 then raise exception 'Use signed review'; end if;
 return new;
end $$;
revoke all on function qubits_review.require_signature() from public,anon,authenticated;
create trigger require_signature before update on public.run_reviews
 for each row execute function qubits_review.require_signature();

create function qubits_review.signature_action(target uuid,decision text,signer text,reason text,attested boolean)
returns text language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 actor uuid:=auth.uid(); login uuid:=(auth.jwt()->>'session_id')::uuid;
 r public.run_reviews%rowtype; current_record jsonb; result_id uuid:=gen_random_uuid();
begin
 if actor is null then raise exception 'Sign in required'; end if;
 if decision='verify' then
   select * into r from public.run_reviews where run_id=target and (author_id=actor or
    (reviewer_id=actor and exists(select 1 from public.lab_members where user_id=actor and role in ('admin','reviewer'))));
   if not found then raise exception 'Unavailable'; end if;
   if r.decided_at is null then return 'pending'; end if;
   if r.signature_id is null then return 'legacy'; end if;
 else
   if decision is null or decision not in ('approved','rejected') or attested is not true
     or signer is null or length(trim(signer)) not between 2 and 100
     or signer !~ '[^[:space:]]' or signer ~ '[[:cntrl:]]'
     or length(reason)>1500 or (decision='rejected' and coalesce(reason,'') !~ '[^[:space:]]')
     then raise exception 'Invalid signature'; end if;
   perform 1 from public.lab_members where user_id=actor and role in ('reviewer','admin') for share;
   if not found then raise exception 'Reviewer required'; end if;
   select * into r from public.run_reviews where run_id=target and reviewer_id=actor
     and author_id<>actor and state='under review' for update;
   if not found then raise exception 'Review unavailable'; end if;
   if not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
     where s.id=login and s.user_id=actor and u.email_confirmed_at is not null
     and s.created_at>=greatest(r.started_at,clock_timestamp()-interval '5 minutes'))
     or not exists(select 1 from jsonb_array_elements(auth.jwt()->'amr') x
     where x->>'method'='password' and to_timestamp((x->>'timestamp')::bigint)
       between clock_timestamp()-interval '5 minutes' and clock_timestamp()+interval '10 seconds')
     then raise exception 'Fresh password sign-in required'; end if;
   update public.run_reviews set state=decision,comment=nullif(trim(reason),''),
     decided_at=clock_timestamp(),signature_id=result_id,signed_name=trim(signer)
     where run_id=target returning * into r;
 end if;
 select jsonb_build_object('review',to_jsonb(r),'run',to_jsonb(c))
   into strict current_record from public.calculation_runs c where c.id=target and c.user_id=r.author_id;
 if decision='verify' then
   if exists(select 1 from qubits_review.decision_receipts d where d.id=r.signature_id
      and d.run_id=target and d.snapshot=current_record) then return 'matched'; end if;
   return 'mismatch';
 end if;
 insert into qubits_review.decision_receipts values(result_id,target,login,current_record);
 return result_id::text;
end $$;
revoke all on function qubits_review.signature_action(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function qubits_review.signature_action(uuid,text,text,text,boolean) to authenticated;
create function public.review_signature(target uuid,decision text,signer text default null,reason text default null,attested boolean default false)
returns text language sql security invoker set search_path='' as $$
 select qubits_review.signature_action(target,decision,signer,reason,attested)
$$;
revoke all on function public.review_signature(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.review_signature(uuid,text,text,text,boolean) to authenticated;
