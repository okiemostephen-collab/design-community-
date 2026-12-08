begin;

create table if not exists public.project_comments (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
 content text not null check(char_length(btrim(content)) between 1 and 3000),
 created_at timestamptz not null default now()
);
create index if not exists project_comments_project_created_idx on public.project_comments(project_id,created_at desc);

create table if not exists public.project_files (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects(id) on delete cascade,
 uploaded_by uuid not null references public.profiles(id) on delete cascade default auth.uid(),
 file_name text not null check(char_length(file_name) between 1 and 255),
 storage_path text not null unique,
 mime_type text not null default 'application/octet-stream',
 size_bytes bigint not null check(size_bytes between 1 and 20971520),
 created_at timestamptz not null default now()
);
create index if not exists project_files_project_created_idx on public.project_files(project_id,created_at desc);

create table if not exists public.project_activity (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects(id) on delete cascade,
 actor_id uuid references public.profiles(id) on delete set null,
 event_type text not null,
 summary text not null check(char_length(summary) between 1 and 500),
 created_at timestamptz not null default now()
);
create index if not exists project_activity_project_created_idx on public.project_activity(project_id,created_at desc);

alter table public.project_comments enable row level security;
alter table public.project_files enable row level security;
alter table public.project_activity enable row level security;

drop policy if exists "Project members read comments" on public.project_comments;
create policy "Project members read comments" on public.project_comments for select to authenticated
using(private.is_project_member(project_id) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());
drop policy if exists "Project members write comments" on public.project_comments;
create policy "Project members write comments" on public.project_comments for insert to authenticated
with check(user_id=(select auth.uid()) and private.is_project_member(project_id));
drop policy if exists "Authors delete own comments" on public.project_comments;
create policy "Authors delete own comments" on public.project_comments for delete to authenticated
using(user_id=(select auth.uid()) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());

drop policy if exists "Project members read files" on public.project_files;
create policy "Project members read files" on public.project_files for select to authenticated
using(private.is_project_member(project_id) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());
drop policy if exists "Project members upload files" on public.project_files;
create policy "Project members upload files" on public.project_files for insert to authenticated
with check(uploaded_by=(select auth.uid()) and private.is_project_member(project_id) and storage_path like project_id::text||'/%' and size_bytes<=20971520);
drop policy if exists "Uploader or owner delete files" on public.project_files;
create policy "Uploader or owner delete files" on public.project_files for delete to authenticated
using(uploaded_by=(select auth.uid()) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());

drop policy if exists "Project members read activity" on public.project_activity;
create policy "Project members read activity" on public.project_activity for select to authenticated
using(private.is_project_member(project_id) or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())) or private.is_admin());

-- Internal activity recorder. Trigger-only function, not exposed to API roles.
create or replace function public.record_project_activity()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_project uuid; v_actor uuid; v_summary text; v_type text;
begin
 v_project:=coalesce(new.project_id,old.project_id);
 v_actor:=auth.uid();
 if tg_table_name='project_tasks' then
   v_type:='task';
   if tg_op='INSERT' then v_summary:='Created task: '||new.title;
   elsif tg_op='UPDATE' and old.status is distinct from new.status then v_summary:='Updated task status: '||new.title||' → '||new.status;
   else v_summary:='Updated task: '||new.title; end if;
 elsif tg_table_name='project_milestones' then
   v_type:='milestone';
   if tg_op='INSERT' then v_summary:='Created milestone: '||new.title;
   elsif tg_op='UPDATE' and old.status is distinct from new.status then v_summary:='Updated milestone status: '||new.title||' → '||new.status;
   else v_summary:='Updated milestone: '||new.title; end if;
 elsif tg_table_name='project_comments' then
   v_type:='comment'; v_summary:='Added a project comment';
 elsif tg_table_name='project_files' then
   v_type:='file'; v_summary:='Shared file: '||new.file_name;
 else return coalesce(new,old);
 end if;
 insert into public.project_activity(project_id,actor_id,event_type,summary)
 values(v_project,v_actor,v_type,v_summary);
 return coalesce(new,old);
end;
$$;
revoke all on function public.record_project_activity() from public,anon,authenticated;
drop trigger if exists project_tasks_activity on public.project_tasks;
create trigger project_tasks_activity after insert or update on public.project_tasks for each row execute function public.record_project_activity();
drop trigger if exists project_milestones_activity on public.project_milestones;
create trigger project_milestones_activity after insert or update on public.project_milestones for each row execute function public.record_project_activity();
drop trigger if exists project_comments_activity on public.project_comments;
create trigger project_comments_activity after insert on public.project_comments for each row execute function public.record_project_activity();
drop trigger if exists project_files_activity on public.project_files;
create trigger project_files_activity after insert on public.project_files for each row execute function public.record_project_activity();

-- Private project file bucket. Object keys start with the project UUID.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('project-files','project-files',false,20971520,
 array['image/jpeg','image/png','image/webp','application/pdf','text/plain','application/zip','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict(id) do update set public=false,file_size_limit=20971520,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "Project members upload project objects" on storage.objects;
create policy "Project members upload project objects" on storage.objects for insert to authenticated
with check(bucket_id='project-files' and private.is_project_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "Project members read project objects" on storage.objects;
create policy "Project members read project objects" on storage.objects for select to authenticated
using(bucket_id='project-files' and private.is_project_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "Project members delete project objects" on storage.objects;
create policy "Project members delete project objects" on storage.objects for delete to authenticated
using(bucket_id='project-files' and private.is_project_member(((storage.foldername(name))[1])::uuid));

grant select,insert,delete on public.project_comments to authenticated;
grant select,insert,delete on public.project_files to authenticated;
grant select on public.project_activity to authenticated;

commit;