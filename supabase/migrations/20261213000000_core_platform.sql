create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-zA-Z0-9_]{3,32}$'),
  display_name text not null check (char_length(display_name) between 1 and 80),
  bio text not null default '' check (char_length(bio) <= 500),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text not null default '' check (char_length(description) <= 2000),
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text not null default '' check (char_length(description) <= 2000),
  visibility text not null default 'public' check (visibility in ('private', 'public')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  visibility text not null default 'public' check (visibility in ('public', 'group', 'private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((visibility = 'group') = (group_id is not null))
);

create table public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.post_saves (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  assignee_id uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_files (
  project_id uuid not null references public.projects (id) on delete cascade,
  path text not null check (
    char_length(path) between 1 and 500
    and path !~ '(^/|^[A-Za-z]:|(^|/)\.\.(/|$))'
    and position(E'\\' in path) = 0
  ),
  language text not null default 'plaintext' check (char_length(language) <= 80),
  content text not null default '',
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (project_id, path)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index projects_owner_id_idx on public.projects (owner_id);
create index projects_visibility_created_at_idx on public.projects (visibility, created_at desc);
create index project_members_user_id_idx on public.project_members (user_id);
create index groups_visibility_created_at_idx on public.groups (visibility, created_at desc);
create index group_members_user_id_idx on public.group_members (user_id);
create index posts_author_created_at_idx on public.posts (author_id, created_at desc);
create index posts_group_created_at_idx on public.posts (group_id, created_at desc);
create index post_saves_user_id_created_at_idx on public.post_saves (user_id, created_at desc);
create index project_tasks_project_status_idx on public.project_tasks (project_id, status);
create index project_files_updated_by_idx on public.project_files (updated_by);
create index comments_post_created_at_idx on public.comments (post_id, created_at);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger projects_set_updated_at before update on public.projects
for each row execute function public.set_updated_at();
create trigger groups_set_updated_at before update on public.groups
for each row execute function public.set_updated_at();
create trigger posts_set_updated_at before update on public.posts
for each row execute function public.set_updated_at();
create trigger project_tasks_set_updated_at before update on public.project_tasks
for each row execute function public.set_updated_at();
create trigger project_files_set_updated_at before update on public.project_files
for each row execute function public.set_updated_at();

create function public.add_project_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.project_members (project_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

create trigger projects_add_owner_membership
after insert on public.projects
for each row execute function public.add_project_owner_membership();

create function public.add_group_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.group_members (group_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

create trigger groups_add_owner_membership
after insert on public.groups
for each row execute function public.add_group_owner_membership();

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  proposed_name text;
begin
  proposed_name = nullif(btrim(new.raw_user_meta_data ->> 'display_name'), '');
  if proposed_name is null then
    proposed_name = coalesce(nullif(split_part(new.email, '@', 1), ''), 'Builder');
  end if;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    'builder_' || substr(replace(new.id::text, '-', ''), 1, 24),
    left(proposed_name, 80)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

insert into public.profiles (id, username, display_name)
select
  u.id,
  'builder_' || substr(replace(u.id::text, '-', ''), 1, 24),
  left(
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(u.email, '@', 1), ''),
      'Builder'
    ),
    80
  )
from auth.users u
on conflict (id) do nothing;

create function public.is_project_member(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_members m
    where m.project_id = target_project_id and m.user_id = (select auth.uid())
  );
$$;

create function public.can_read_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = target_project_id
      and (p.owner_id = (select auth.uid()) or p.visibility = 'public'
        or exists (
          select 1 from public.project_members m
          where m.project_id = p.id and m.user_id = (select auth.uid())
        ))
  );
$$;

create function public.can_manage_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = target_project_id and p.owner_id = (select auth.uid())
  ) or exists (
    select 1 from public.project_members m
    where m.project_id = target_project_id and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  );
$$;

create function public.can_edit_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = target_project_id and p.owner_id = (select auth.uid())
  ) or exists (
    select 1 from public.project_members m
    where m.project_id = target_project_id and m.user_id = (select auth.uid())
  );
$$;

create function public.is_group_member(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = target_group_id and m.user_id = (select auth.uid())
  );
$$;

create function public.can_read_group(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.groups g
    where g.id = target_group_id
      and (g.owner_id = (select auth.uid()) or g.visibility = 'public'
        or exists (
          select 1 from public.group_members m
          where m.group_id = g.id and m.user_id = (select auth.uid())
        ))
  );
$$;

create function public.can_manage_group(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.groups g
    where g.id = target_group_id and g.owner_id = (select auth.uid())
  ) or exists (
    select 1 from public.group_members m
    where m.group_id = target_group_id and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  );
$$;

create function public.can_read_post(target_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.posts p
    where p.id = target_post_id
      and (
        p.author_id = (select auth.uid())
        or (p.visibility = 'public' and p.group_id is null)
        or (p.visibility = 'group' and public.is_group_member(p.group_id))
      )
  );
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.add_project_owner_membership() from public, anon, authenticated;
revoke all on function public.add_group_owner_membership() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.is_project_member(uuid) from public, anon, authenticated;
revoke all on function public.can_read_project(uuid) from public, anon, authenticated;
revoke all on function public.can_manage_project(uuid) from public, anon, authenticated;
revoke all on function public.can_edit_project(uuid) from public, anon, authenticated;
revoke all on function public.is_group_member(uuid) from public, anon, authenticated;
revoke all on function public.can_read_group(uuid) from public, anon, authenticated;
revoke all on function public.can_manage_group(uuid) from public, anon, authenticated;
revoke all on function public.can_read_post(uuid) from public, anon, authenticated;
grant execute on function public.is_project_member(uuid) to authenticated;
grant execute on function public.can_read_project(uuid) to authenticated;
grant execute on function public.can_manage_project(uuid) to authenticated;
grant execute on function public.can_edit_project(uuid) to authenticated;
grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.can_read_group(uuid) to authenticated;
grant execute on function public.can_manage_group(uuid) to authenticated;
grant execute on function public.can_read_post(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_saves enable row level security;
alter table public.project_tasks enable row level security;
alter table public.project_files enable row level security;
alter table public.comments enable row level security;

create policy "Profiles are visible to signed-in users"
on public.profiles for select to authenticated using (true);
create policy "Users update their own profile"
on public.profiles for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Users read public or joined projects"
on public.projects for select to authenticated using (public.can_read_project(id));
create policy "Users create projects they own"
on public.projects for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Project managers update projects"
on public.projects for update to authenticated using (public.can_manage_project(id))
with check (public.can_manage_project(id));
create policy "Project owners delete projects"
on public.projects for delete to authenticated using (owner_id = (select auth.uid()));

create policy "Users read memberships for readable projects"
on public.project_members for select to authenticated using (public.can_read_project(project_id));
create policy "Managers or public project members add members"
on public.project_members for insert to authenticated with check (
  (public.can_manage_project(project_id) and role in ('admin', 'member'))
  or (
    user_id = (select auth.uid()) and role = 'member'
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.visibility = 'public'
    )
  )
);
create policy "Project managers change member roles"
on public.project_members for update to authenticated using (
  public.can_manage_project(project_id) and role <> 'owner'
)
with check (public.can_manage_project(project_id) and role in ('admin', 'member'));
create policy "Managers or members remove memberships"
on public.project_members for delete to authenticated using (
  (public.can_manage_project(project_id) and role <> 'owner')
  or (user_id = (select auth.uid()) and role = 'member')
);

create policy "Users read public or joined groups"
on public.groups for select to authenticated using (public.can_read_group(id));
create policy "Users create groups they own"
on public.groups for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Group managers update groups"
on public.groups for update to authenticated using (public.can_manage_group(id))
with check (public.can_manage_group(id));
create policy "Group owners delete groups"
on public.groups for delete to authenticated using (owner_id = (select auth.uid()));

create policy "Users read memberships for readable groups"
on public.group_members for select to authenticated using (public.can_read_group(group_id));
create policy "Managers or public group members add members"
on public.group_members for insert to authenticated with check (
  (public.can_manage_group(group_id) and role in ('admin', 'member'))
  or (
    user_id = (select auth.uid()) and role = 'member'
    and exists (
      select 1 from public.groups g
      where g.id = group_id and g.visibility = 'public'
    )
  )
);
create policy "Group managers change member roles"
on public.group_members for update to authenticated using (
  public.can_manage_group(group_id) and role <> 'owner'
)
with check (public.can_manage_group(group_id) and role in ('admin', 'member'));
create policy "Managers or members remove group memberships"
on public.group_members for delete to authenticated using (
  (public.can_manage_group(group_id) and role <> 'owner')
  or (user_id = (select auth.uid()) and role = 'member')
);

create policy "Users read visible posts"
on public.posts for select to authenticated using (public.can_read_post(id));
create policy "Users create their own posts"
on public.posts for insert to authenticated with check (
  author_id = (select auth.uid())
  and (
    (visibility = 'public' and group_id is null)
    or (visibility = 'private' and group_id is null)
    or (visibility = 'group' and public.is_group_member(group_id))
  )
);
create policy "Authors update their own posts"
on public.posts for update to authenticated using (author_id = (select auth.uid()))
with check (
  author_id = (select auth.uid())
  and (
    (visibility = 'public' and group_id is null)
    or (visibility = 'private' and group_id is null)
    or (visibility = 'group' and public.is_group_member(group_id))
  )
);
create policy "Authors delete their own posts"
on public.posts for delete to authenticated using (author_id = (select auth.uid()));

create policy "Users read likes on visible posts"
on public.post_likes for select to authenticated using (public.can_read_post(post_id));
create policy "Users like visible posts as themselves"
on public.post_likes for insert to authenticated with check (
  user_id = (select auth.uid()) and public.can_read_post(post_id)
);
create policy "Users remove their own likes"
on public.post_likes for delete to authenticated using (user_id = (select auth.uid()));

create policy "Users read their saved posts"
on public.post_saves for select to authenticated using (user_id = (select auth.uid()));
create policy "Users save posts they can read"
on public.post_saves for insert to authenticated with check (
  user_id = (select auth.uid()) and public.can_read_post(post_id)
);
create policy "Users remove their own saved posts"
on public.post_saves for delete to authenticated using (user_id = (select auth.uid()));

create policy "Users read tasks in readable projects"
on public.project_tasks for select to authenticated using (public.can_read_project(project_id));
create policy "Project members create tasks"
on public.project_tasks for insert to authenticated with check (
  created_by = (select auth.uid()) and public.can_edit_project(project_id)
  and (assignee_id is null or exists (
    select 1 from public.project_members m where m.project_id = project_id and m.user_id = assignee_id
  ))
);
create policy "Project members update tasks"
on public.project_tasks for update to authenticated using (public.can_edit_project(project_id))
with check (
  public.can_edit_project(project_id)
  and (assignee_id is null or exists (
    select 1 from public.project_members m where m.project_id = project_id and m.user_id = assignee_id
  ))
);
create policy "Project members delete tasks"
on public.project_tasks for delete to authenticated using (public.can_edit_project(project_id));

create policy "Users read files in readable projects"
on public.project_files for select to authenticated using (public.can_read_project(project_id));
create policy "Project members create files"
on public.project_files for insert to authenticated with check (
  updated_by = (select auth.uid()) and public.can_edit_project(project_id)
);
create policy "Project members update files"
on public.project_files for update to authenticated using (public.can_edit_project(project_id))
with check (updated_by = (select auth.uid()) and public.can_edit_project(project_id));
create policy "Project members delete files"
on public.project_files for delete to authenticated using (public.can_edit_project(project_id));

create policy "Users read comments on visible posts"
on public.comments for select to authenticated using (public.can_read_post(post_id));
create policy "Users comment on visible posts"
on public.comments for insert to authenticated with check (
  author_id = (select auth.uid()) and public.can_read_post(post_id)
);
create policy "Authors edit their comments"
on public.comments for update to authenticated using (author_id = (select auth.uid()))
with check (author_id = (select auth.uid()) and public.can_read_post(post_id));
create policy "Authors delete their comments"
on public.comments for delete to authenticated using (author_id = (select auth.uid()));

revoke all on public.profiles, public.projects, public.project_members, public.groups,
  public.group_members, public.posts, public.post_likes, public.post_saves,
  public.project_tasks, public.project_files, public.comments from anon, authenticated;
grant select, insert, delete on public.profiles, public.projects, public.project_members,
  public.groups, public.group_members, public.posts, public.post_likes, public.post_saves,
  public.project_tasks, public.project_files, public.comments to authenticated;
grant update (username, display_name, bio, avatar_url) on public.profiles to authenticated;
grant update (name, description, visibility) on public.projects, public.groups to authenticated;
grant update (role) on public.project_members, public.group_members to authenticated;
grant update (body, visibility, group_id) on public.posts to authenticated;
grant update (assignee_id, title, description, status, due_at) on public.project_tasks to authenticated;
grant update (project_id, path, language, content, updated_by) on public.project_files to authenticated;
grant update (body) on public.comments to authenticated;
