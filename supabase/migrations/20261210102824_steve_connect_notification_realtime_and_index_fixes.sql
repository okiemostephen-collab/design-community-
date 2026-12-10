-- Steve Connect notification realtime and index maintenance.
-- Applied to production project ovfkhwkpvlxlqigpvdwx as migration 20261210102824.
-- The duplicate policies removed below were superseded by the owner-scoped ALL policy.

drop policy if exists "Users create own notification preferences"
  on public.notification_preferences;
drop policy if exists "Users read own notification preferences"
  on public.notification_preferences;
drop policy if exists "Users update own notification preferences"
  on public.notification_preferences;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'member_notifications'
  ) then
    alter publication supabase_realtime add table public.member_notifications;
  end if;
end
$$;

create index if not exists community_announcements_created_by_idx
  on public.community_announcements (created_by);
create index if not exists project_activity_actor_id_idx
  on public.project_activity (actor_id);
create index if not exists project_comments_user_id_idx
  on public.project_comments (user_id);
create index if not exists project_files_uploaded_by_idx
  on public.project_files (uploaded_by);
create index if not exists project_milestones_created_by_idx
  on public.project_milestones (created_by);
create index if not exists project_notifications_project_id_idx
  on public.project_notifications (project_id);
create index if not exists project_notifications_task_id_idx
  on public.project_notifications (task_id);
create index if not exists project_tasks_created_by_idx
  on public.project_tasks (created_by);

drop index if exists public.project_milestones_project_idx;
drop index if exists public.project_tasks_assignee_idx;
drop index if exists public.project_tasks_project_idx;
