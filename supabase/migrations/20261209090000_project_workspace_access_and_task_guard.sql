-- Steve Connect project membership visibility and task progress guard.
begin;
drop policy if exists "Team members can view project memberships" on public.project_members;
create policy "Team members can view project memberships" on public.project_members
for select to authenticated using (
 user_id=(select auth.uid())
 or exists(select 1 from public.project_members mine where mine.project_id=project_members.project_id and mine.user_id=(select auth.uid()))
 or exists(select 1 from public.projects p where p.id=project_members.project_id and p.owner_id=(select auth.uid()))
 or private.is_admin()
);

create or replace function public.guard_project_task_updates()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.assignee_id=(select auth.uid())
    and not exists(select 1 from public.projects p where p.id=old.project_id and p.owner_id=(select auth.uid()))
    and not private.is_admin() then
   if new.project_id is distinct from old.project_id
      or new.milestone_id is distinct from old.milestone_id
      or new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.assignee_id is distinct from old.assignee_id
      or new.created_by is distinct from old.created_by
      or new.due_date is distinct from old.due_date then
     raise exception 'Assignees may update task status only.';
   end if;
 end if;
 new.updated_at=pg_catalog.now();
 return new;
end;
$$;
revoke all on function public.guard_project_task_updates() from public,anon,authenticated;
drop trigger if exists guard_project_task_updates_trigger on public.project_tasks;
create trigger guard_project_task_updates_trigger before update on public.project_tasks
for each row execute function public.guard_project_task_updates();
commit;