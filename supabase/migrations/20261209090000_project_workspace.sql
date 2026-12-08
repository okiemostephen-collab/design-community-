-- Steve Connect project collaboration workspace
begin;
create table if not exists public.project_milestones (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 140),
 description text not null default '' check(char_length(description)<=1200),
 due_date date,
 status text not null default 'upcoming' check(status in ('upcoming','in_progress','completed')),
 created_by uuid not null references public.profiles(id) on delete cascade default auth.uid(),
 created_at timestamptz not null default now()
);
create table if not exists public.project_tasks (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects(id) on delete cascade,
 milestone_id uuid references public.project_milestones(id) on delete set null,
 title text not null check(char_length(btrim(title)) between 1 and 140),
 description text not null default '' check(char_length(description)<=1200),
 assignee_id uuid references public.profiles(id) on delete set null,
 created_by uuid not null references public.profiles(id) on delete cascade default auth.uid(),
 status text not null default 'todo' check(status in ('todo','in_progress','done')),
 due_date date,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists project_tasks_project_idx on public.project_tasks(project_id,created_at desc);
create index if not exists project_tasks_assignee_idx on public.project_tasks(assignee_id,status);
create index if not exists project_milestones_project_idx on public.project_milestones(project_id,due_date);
alter table public.project_tasks enable row level security;
alter table public.project_milestones enable row level security;

create or replace function private.is_project_member(p_project_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.project_members pm where pm.project_id=p_project_id and pm.user_id=(select auth.uid()));
$$;
revoke all on function private.is_project_member(uuid) from public,anon;
grant execute on function private.is_project_member(uuid) to authenticated;
grant usage on schema private to authenticated;

drop policy if exists "Approved members can create projects" on public.projects;
drop policy if exists "Designers can create projects" on public.projects;
create policy "Approved members can create projects" on public.projects
for insert to authenticated with check(owner_id=(select auth.uid()) and private.is_approved_member());

create or replace function public.add_project_owner_as_member()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.project_members(project_id,user_id,member_role) values(new.id,new.owner_id,'member')
 on conflict(project_id,user_id) do nothing;
 return new;
end; $$;
revoke all on function public.add_project_owner_as_member() from public,anon,authenticated;
drop trigger if exists add_project_owner_to_team on public.projects;
create trigger add_project_owner_to_team after insert on public.projects
for each row execute function public.add_project_owner_as_member();

drop policy if exists "Users can view their project memberships" on public.project_members;
drop policy if exists "Project owners can add members" on public.project_members;
drop policy if exists "Approved members can join projects" on public.project_members;
create policy "Project teams can view memberships" on public.project_members
for select to authenticated using(
 user_id=(select auth.uid()) or private.is_project_member(project_id)
 or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid()))
 or private.is_admin()
);
create policy "Approved members can join projects" on public.project_members
for insert to authenticated with check(user_id=(select auth.uid()) and private.is_approved_member()
 and exists(select 1 from public.projects p where p.id=project_id));
create policy "Project owners can add members" on public.project_members
for insert to authenticated with check(
 exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid()))
 and exists(select 1 from public.profiles pr where pr.id=user_id and pr.approval_status='approved')
);

drop policy if exists "Project team can read tasks" on public.project_tasks;
create policy "Project team can read tasks" on public.project_tasks for select to authenticated
using(private.is_project_member(project_id) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());
drop policy if exists "Project team can create tasks" on public.project_tasks;
create policy "Project team can create tasks" on public.project_tasks for insert to authenticated
with check(created_by=(select auth.uid()) and (private.is_project_member(project_id) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin())
 and (assignee_id is null or exists(select 1 from public.project_members pm where pm.project_id=project_id and pm.user_id=assignee_id)));
drop policy if exists "Assignees and owners can update tasks" on public.project_tasks;
create policy "Assignees and owners can update tasks" on public.project_tasks for update to authenticated
using(assignee_id=(select auth.uid()) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin())
with check(assignee_id=(select auth.uid()) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());
drop policy if exists "Task creators and owners can delete tasks" on public.project_tasks;
create policy "Task creators and owners can delete tasks" on public.project_tasks for delete to authenticated
using(created_by=(select auth.uid()) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());

drop policy if exists "Project team can read milestones" on public.project_milestones;
create policy "Project team can read milestones" on public.project_milestones for select to authenticated
using(private.is_project_member(project_id) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());
drop policy if exists "Project team can create milestones" on public.project_milestones;
create policy "Project team can create milestones" on public.project_milestones for insert to authenticated
with check(created_by=(select auth.uid()) and (private.is_project_member(project_id) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin()));
drop policy if exists "Project owners can manage milestones" on public.project_milestones;
create policy "Project owners can manage milestones" on public.project_milestones for update to authenticated
using(exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin())
with check(exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());
drop policy if exists "Project owners can delete milestones" on public.project_milestones;
create policy "Project owners can delete milestones" on public.project_milestones for delete to authenticated
using(exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());

grant select,insert,update,delete on public.project_tasks to authenticated;
grant select,insert,update,delete on public.project_milestones to authenticated;
commit;