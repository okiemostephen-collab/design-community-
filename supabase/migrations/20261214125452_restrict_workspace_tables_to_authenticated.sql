-- Restrict the new workspace tables to signed-in users.
-- RLS policies continue to enforce per-user and per-project access.
revoke all privileges on table
  public.profile_details,
  public.project_task_submissions,
  public.direct_messages
from anon;
