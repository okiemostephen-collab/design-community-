-- Restore authenticated access to the private authorization helpers used by
-- profiles RLS policies. This is required for profile reads/updates and admin
-- role checks to evaluate correctly after moving helper functions to private.
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_approved_member() to authenticated;
