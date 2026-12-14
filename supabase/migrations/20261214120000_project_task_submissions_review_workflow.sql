-- Task submissions and review workflow. RLS keeps submissions inside the project team.
begin;
create table if not exists public.project_task_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.project_tasks(id) on delete cascade,
  submitted_by uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  submission_text text not null check (char_length(btrim(submission_text)) between 1 and 5000),
  attachment_url text check (attachment_url is null or (char_length(attachment_url) <= 500 and attachment_url ~ '^https://')),
  status text not null default 'submitted' check (status in ('submitted','changes_requested','approved')),
  review_feedback text not null default '' check (char_length(review_feedback) <= 2000),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists project_task_submissions_task_created_idx on public.project_task_submissions(task_id, created_at desc);
create index if not exists project_task_submissions_author_idx on public.project_task_submissions(submitted_by, created_at desc);
alter table public.project_task_submissions enable row level security;
create policy "Project members can read task submissions" on public.project_task_submissions for select to authenticated
using (private.is_project_member((select t.project_id from public.project_tasks t where t.id = task_id)) or (select private.is_admin()));
create policy "Assignees can submit task work" on public.project_task_submissions for insert to authenticated
with check (submitted_by = (select auth.uid()) and status = 'submitted' and review_feedback = '' and reviewed_by is null and reviewed_at is null
and exists (select 1 from public.project_tasks t where t.id = task_id and t.assignee_id = (select auth.uid()) and private.is_project_member(t.project_id)));
create policy "Project leads can review task submissions" on public.project_task_submissions for update to authenticated
using (exists (select 1 from public.project_tasks t join public.projects p on p.id = t.project_id where t.id = task_id and (p.owner_id = (select auth.uid()) or t.created_by = (select auth.uid()))) or (select private.is_admin()))
with check (status in ('changes_requested','approved') and reviewed_by = (select auth.uid()) and reviewed_at is not null
and (exists (select 1 from public.project_tasks t join public.projects p on p.id = t.project_id where t.id = task_id and (p.owner_id = (select auth.uid()) or t.created_by = (select auth.uid()))) or (select private.is_admin())));
grant select, insert on public.project_task_submissions to authenticated;
grant update (status, review_feedback, reviewed_by, reviewed_at) on public.project_task_submissions to authenticated;
commit;