-- Remove one exact duplicate permissive SELECT policy.
-- The retained policy has the same role, command, and USING expression.
-- Effective access remains unchanged.
drop policy if exists "Team members can view project memberships"
  on public.project_members;
