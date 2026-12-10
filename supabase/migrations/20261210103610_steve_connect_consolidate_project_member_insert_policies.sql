-- Consolidate two INSERT policies while preserving their union of allowed rows.
drop policy if exists "Approved members can join projects"
  on public.project_members;
drop policy if exists "Project owners can add members"
  on public.project_members;

create policy "Approved members and project owners can add project members"
on public.project_members
for insert
to authenticated
with check (
  (
    user_id = (select auth.uid())
    and private.is_approved_member()
    and exists (
      select 1
      from public.projects p
      where p.id = project_members.project_id
    )
  )
  or
  (
    exists (
      select 1
      from public.projects p
      where p.id = project_members.project_id
        and p.owner_id = (select auth.uid())
    )
    and exists (
      select 1
      from public.profiles pr
      where pr.id = project_members.user_id
        and pr.approval_status = 'approved'
    )
  )
);
