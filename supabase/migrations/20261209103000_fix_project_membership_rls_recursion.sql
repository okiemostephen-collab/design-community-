-- Avoid recursive RLS when project teammates read membership lists.
begin;
create or replace function private.is_project_member(p_project_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.project_members pm
   where pm.project_id=p_project_id and pm.user_id=(select auth.uid()));
$$;
revoke all on function private.is_project_member(uuid) from public,anon;
grant execute on function private.is_project_member(uuid) to authenticated;

drop policy if exists "Team members can view project memberships" on public.project_members;
drop policy if exists "Users can view their project memberships" on public.project_members;
create policy "Team members can view project memberships" on public.project_members
for select to authenticated using (
 user_id=(select auth.uid())
 or private.is_project_member(project_id)
 or exists(select 1 from public.projects p where p.id=project_members.project_id and p.owner_id=(select auth.uid()))
 or private.is_admin()
);
commit;