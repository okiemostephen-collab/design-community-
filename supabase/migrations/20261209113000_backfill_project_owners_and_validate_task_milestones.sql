-- Backfill owners into teams for projects that existed before the owner-membership trigger.
insert into public.project_members(project_id,user_id,member_role)
select p.id,p.owner_id,'member' from public.projects p
on conflict(project_id,user_id) do nothing;

-- Prevent attaching a task to a milestone belonging to a different project.
create or replace function public.validate_task_milestone_project()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.milestone_id is not null and not exists(
   select 1 from public.project_milestones m
   where m.id=new.milestone_id and m.project_id=new.project_id
 ) then
   raise exception 'The selected milestone must belong to this project.';
 end if;
 return new;
end;
$$;
revoke all on function public.validate_task_milestone_project() from public,anon,authenticated;
drop trigger if exists validate_task_milestone_project_trigger on public.project_tasks;
create trigger validate_task_milestone_project_trigger
before insert or update of project_id,milestone_id on public.project_tasks
for each row execute function public.validate_task_milestone_project();