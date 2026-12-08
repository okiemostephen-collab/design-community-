begin;
create table if not exists public.project_notifications(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 project_id uuid not null references public.projects(id) on delete cascade,
 task_id uuid references public.project_tasks(id) on delete cascade,
 notification_type text not null,
 message text not null check(char_length(message) between 1 and 500),
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists project_notifications_user_created_idx on public.project_notifications(user_id,created_at desc);
alter table public.project_notifications enable row level security;
drop policy if exists "Members read own project notifications" on public.project_notifications;
create policy "Members read own project notifications" on public.project_notifications for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "Members mark own notifications read" on public.project_notifications;
create policy "Members mark own notifications read" on public.project_notifications for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select,update on public.project_notifications to authenticated;

create or replace function public.notify_project_task_assignment()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.assignee_id is not null and (tg_op='INSERT' or old.assignee_id is distinct from new.assignee_id) then
  insert into public.project_notifications(user_id,project_id,task_id,notification_type,message)
  values(new.assignee_id,new.project_id,new.id,'task_assigned','You were assigned a task: '||new.title);
 end if;
 return new;
end;
$$;
revoke all on function public.notify_project_task_assignment() from public,anon,authenticated;
drop trigger if exists notify_project_task_assignment_trigger on public.project_tasks;
create trigger notify_project_task_assignment_trigger after insert or update of assignee_id on public.project_tasks for each row execute function public.notify_project_task_assignment();
commit;