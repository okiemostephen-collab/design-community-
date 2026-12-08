-- Let project teammates update milestone status while protecting milestone details.
begin;
drop policy if exists "Project owners can manage milestones" on public.project_milestones;
drop policy if exists "Project team can update milestone progress" on public.project_milestones;
create policy "Project team can update milestone progress" on public.project_milestones
for update to authenticated
using (
 private.is_project_member(project_id)
 or exists(select 1 from public.projects p where p.id=project_milestones.project_id and p.owner_id=(select auth.uid()))
 or private.is_admin()
)
with check (
 private.is_project_member(project_id)
 or exists(select 1 from public.projects p where p.id=project_milestones.project_id and p.owner_id=(select auth.uid()))
 or private.is_admin()
);

create or replace function public.guard_project_milestone_updates()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if private.is_project_member(old.project_id)
    and not exists(select 1 from public.projects p where p.id=old.project_id and p.owner_id=(select auth.uid()))
    and not private.is_admin() then
   if new.project_id is distinct from old.project_id
      or new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.due_date is distinct from old.due_date
      or new.created_by is distinct from old.created_by then
     raise exception 'Project members may update milestone status only.';
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.guard_project_milestone_updates() from public,anon,authenticated;
drop trigger if exists guard_project_milestone_updates_trigger on public.project_milestones;
create trigger guard_project_milestone_updates_trigger before update on public.project_milestones
for each row execute function public.guard_project_milestone_updates();
commit;