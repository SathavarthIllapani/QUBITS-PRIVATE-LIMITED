-- Keep signed decisions and their original verification snapshots unchanged.
-- The existing review_action RPC checks role, assignment, transition and rejection reason.
create or replace function qubits_review.require_signature() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.decided_at is not null then raise exception 'Decision already final'; end if;
 if new.decided_at is not null then
   if old.state <> 'under review' or old.reviewer_id is distinct from auth.uid()
      or old.author_id=auth.uid() or new.reviewer_id<>old.reviewer_id
      or new.author_id<>old.author_id or new.run_id<>old.run_id
      or (new.state='rejected' and coalesce(new.comment,'') !~ '[^[:space:]]')
      then raise exception 'Invalid decision'; end if;
   perform 1 from public.lab_members where user_id=auth.uid() and role in ('admin','reviewer') for share;
   if not found then raise exception 'Reviewer required'; end if;
   if not exists (select 1 from auth.sessions s join auth.users u on u.id=s.user_id
     where s.id=(auth.jwt()->>'session_id')::uuid and s.user_id=auth.uid()
       and u.email_confirmed_at is not null and u.deleted_at is null
       and (s.not_after is null or s.not_after>clock_timestamp()))
     then raise exception 'Active session required'; end if;
 end if;
 return new;
end $$;
revoke all on function qubits_review.require_signature() from public,anon,authenticated;
