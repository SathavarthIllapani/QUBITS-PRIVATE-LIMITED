-- Return only display names for eligible reviewers and version metadata for visible runs.
create function qubits_review.review_labels() returns jsonb
language sql stable security definer set search_path='' as $$
with recursive me as (
 select auth.uid() as id,(select role from public.lab_members where user_id=auth.uid()) as role
), visible as (
 select c.id,c.previous_run,c.user_id from public.calculation_runs c cross join me
 where c.user_id=me.id or (me.role in ('admin','reviewer') and exists (
   select 1 from public.run_reviews r where r.run_id=c.id and r.reviewer_id=me.id
 ))
), ancestry as (
 select id,previous_run,user_id,1 as version from visible
 union all
 select a.id,p.previous_run,a.user_id,a.version+1 from ancestry a
 join public.calculation_runs p on p.id=a.previous_run and p.user_id=a.user_id
), names as (
 select p.id,left(trim(p.display_name),80) as name
 from public.profiles p join public.lab_members m on m.user_id=p.id cross join me
 where me.role in ('admin','analyst','reviewer') and m.role in ('admin','reviewer')
 and nullif(trim(p.display_name),'') is not null and position('@' in p.display_name)=0
)
select jsonb_build_object(
 'names',coalesce((select jsonb_object_agg(id,name) from names),'{}'::jsonb),
 'versions',coalesce((select jsonb_object_agg(id,version) from ancestry where previous_run is null),'{}'::jsonb),
 'superseded',coalesce((select jsonb_agg(previous_run) from visible,me where user_id=me.id and previous_run is not null),'[]'::jsonb)
)
$$;
revoke all on function qubits_review.review_labels() from public,anon,authenticated;
grant execute on function qubits_review.review_labels() to authenticated;
create function public.review_labels() returns jsonb
language sql stable security invoker set search_path='' as $$select qubits_review.review_labels()$$;
revoke all on function public.review_labels() from public,anon,authenticated;
grant execute on function public.review_labels() to authenticated;
