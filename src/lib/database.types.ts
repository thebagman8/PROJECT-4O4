type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

type TimestampColumns = {
  created_at: string
  updated_at: string
}

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        { id: string; username: string; display_name: string; bio: string; avatar_url: string | null } & TimestampColumns,
        { id: string; username: string; display_name: string; bio?: string; avatar_url?: string | null },
        { username?: string; display_name?: string; bio?: string; avatar_url?: string | null }
      >
      projects: Table<
        { id: string; owner_id: string; name: string; description: string; visibility: 'private' | 'public' } & TimestampColumns,
        { id?: string; owner_id: string; name: string; description?: string; visibility?: 'private' | 'public' },
        { name?: string; description?: string; visibility?: 'private' | 'public' }
      >
      project_members: Table<
        { project_id: string; user_id: string; role: 'owner' | 'admin' | 'member'; created_at: string },
        { project_id: string; user_id: string; role?: 'owner' | 'admin' | 'member' },
        { role?: 'owner' | 'admin' | 'member' }
      >
      groups: Table<
        { id: string; owner_id: string; name: string; description: string; visibility: 'private' | 'public' } & TimestampColumns,
        { id?: string; owner_id: string; name: string; description?: string; visibility?: 'private' | 'public' },
        { name?: string; description?: string; visibility?: 'private' | 'public' }
      >
      group_members: Table<
        { group_id: string; user_id: string; role: 'owner' | 'admin' | 'member'; created_at: string },
        { group_id: string; user_id: string; role?: 'owner' | 'admin' | 'member' },
        { role?: 'owner' | 'admin' | 'member' }
      >
      posts: Table<
        { id: string; author_id: string; group_id: string | null; body: string; visibility: 'public' | 'group' | 'private' } & TimestampColumns,
        { id?: string; author_id: string; group_id?: string | null; body: string; visibility?: 'public' | 'group' | 'private' },
        { body?: string; group_id?: string | null; visibility?: 'public' | 'group' | 'private' }
      >
      post_likes: Table<
        { post_id: string; user_id: string; created_at: string },
        { post_id: string; user_id: string },
        never
      >
      post_saves: Table<
        { post_id: string; user_id: string; created_at: string },
        { post_id: string; user_id: string },
        never
      >
      project_tasks: Table<
        {
          id: string
          project_id: string
          created_by: string | null
          assignee_id: string | null
          title: string
          description: string
          status: 'todo' | 'in_progress' | 'done'
          due_at: string | null
        } & TimestampColumns,
        {
          id?: string
          project_id: string
          created_by?: string | null
          assignee_id?: string | null
          title: string
          description?: string
          status?: 'todo' | 'in_progress' | 'done'
          due_at?: string | null
        },
        { assignee_id?: string | null; title?: string; description?: string; status?: 'todo' | 'in_progress' | 'done'; due_at?: string | null }
      >
      project_files: Table<
        { project_id: string; path: string; language: string; content: string; updated_by: string | null; updated_at: string },
        { project_id: string; path: string; language?: string; content?: string; updated_by?: string | null },
        { language?: string; content?: string; updated_by?: string | null }
      >
      comments: Table<
        { id: string; post_id: string; author_id: string; body: string; created_at: string },
        { id?: string; post_id: string; author_id: string; body: string },
        { body?: string }
      >
      direct_messages: Table<
        { id: string; sender_id: string; recipient_id: string; body: string; created_at: string },
        { id?: string; sender_id: string; recipient_id: string; body: string; created_at?: string },
        never
      >
    }
    Views: { [_ in never]: never }
    Functions: { [_ in never]: never }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}

export type Tables<Name extends keyof Database['public']['Tables']> = Database['public']['Tables'][Name]['Row']
