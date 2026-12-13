do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'project_files'
  ) then
    alter publication supabase_realtime add table public.project_files;
  end if;
end;
$$;

grant update (project_id, path, language, content, updated_by)
on public.project_files to authenticated;
