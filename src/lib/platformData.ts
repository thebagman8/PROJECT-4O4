import type { Tables } from './database.types'
import { supabaseClient } from './supabase'

export type PlatformPost = {
  id: string
  author: string
  handle: string
  avatar: string
  time: string
  text: string
  tags: string[]
  likes: number
  comments: number
  liked?: boolean
  saved?: boolean
}

export type PlatformGroup = {
  id: string
  name: string
  initials: string
  members: string
  color: string
  joined?: boolean
  topic: string
}

export type PlatformProject = {
  id: string
  name: string
  description: string
  stack: string[]
  progress: number
  members: number
  color: string
  editable?: boolean
  joinable?: boolean
}

export type PlatformTask = { id: string; title: string; done: boolean; projectId?: string }

export type MessageContact = {
  id: string
  name: string
  handle: string
  avatar: string
}

export type DirectMessage = {
  id: string
  senderId: string
  recipientId: string
  body: string
  createdAt: string
}

export type PlatformSnapshot = {
  posts: PlatformPost[]
  groups: PlatformGroup[]
  projects: PlatformProject[]
  tasks: PlatformTask[]
}

type ProfileRow = Pick<Tables<'profiles'>, 'id' | 'username' | 'display_name'>
type PostRow = Pick<Tables<'posts'>, 'id' | 'author_id' | 'body' | 'created_at'>
type GroupRow = Pick<Tables<'groups'>, 'id' | 'name' | 'description'>
type GroupMemberRow = Pick<Tables<'group_members'>, 'group_id' | 'user_id'>
type ProjectRow = Pick<Tables<'projects'>, 'id' | 'owner_id' | 'name' | 'description' | 'visibility'>
type ProjectMemberRow = Pick<Tables<'project_members'>, 'project_id' | 'user_id'>
type TaskRow = Pick<Tables<'project_tasks'>, 'id' | 'project_id' | 'title' | 'status'>
type LikeRow = Pick<Tables<'post_likes'>, 'post_id' | 'user_id'>
type CommentRow = Pick<Tables<'comments'>, 'post_id'>
type SavedPostRow = Pick<Tables<'post_saves'>, 'post_id'>
type DirectMessageRow = Pick<Tables<'direct_messages'>, 'id' | 'sender_id' | 'recipient_id' | 'body' | 'created_at'>
type MessageProfileRow = Pick<Tables<'profiles'>, 'id' | 'username' | 'display_name'>

export type ServerProjectFile = Pick<Tables<'project_files'>, 'path' | 'language' | 'content' | 'updated_by'>

function getClient() {
  if (!supabaseClient) throw new Error('Supabase is not configured.')
  return supabaseClient
}

function throwOnError(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'BU'
}

function relativeTime(value: string) {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return 'recently'

  const seconds = Math.round((timestamp - Date.now()) / 1000)
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  if (Math.abs(seconds) < 60) return formatter.format(seconds, 'second')
  const minutes = Math.round(seconds / 60)
  if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return formatter.format(hours, 'hour')
  return formatter.format(Math.round(hours / 24), 'day')
}

function requireRows<T>(data: T[] | null, error: { message: string } | null): T[] {
  throwOnError(error)
  if (!data) throw new Error('The server returned no data.')
  return data
}

function messageContact(profile: MessageProfileRow): MessageContact {
  return {
    id: profile.id,
    name: profile.display_name,
    handle: `@${profile.username}`,
    avatar: initials(profile.display_name),
  }
}

function isDirectMessageRow(value: unknown): value is DirectMessageRow {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.sender_id === 'string'
    && typeof value.recipient_id === 'string'
    && typeof value.body === 'string'
    && typeof value.created_at === 'string'
}

function directMessage(row: DirectMessageRow): DirectMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    body: row.body,
    createdAt: row.created_at,
  }
}

export async function loadDirectMessageSnapshot(userId: string) {
  const client = getClient()
  const { data, error } = await client
    .from('direct_messages')
    .select('id, sender_id, recipient_id, body, created_at')
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(500)
  const rows = requireRows<DirectMessageRow>(data, error)
  const contactIds = [...new Set(rows.map((row) => row.sender_id === userId ? row.recipient_id : row.sender_id))]
  let contacts: MessageContact[] = []
  if (contactIds.length) {
    const { data: profiles, error: profilesError } = await client
      .from('profiles')
      .select('id, username, display_name')
      .in('id', contactIds)
    const profilesById = new Map(requireRows<MessageProfileRow>(profiles, profilesError)
      .map((profile) => [profile.id, profile]))
    contacts = contactIds.flatMap((id) => {
      const profile = profilesById.get(id)
      return profile ? [messageContact(profile)] : []
    })
  }
  return {
    contacts,
    messages: rows.reverse().map(directMessage),
  }
}

export async function loadMessageContact(profileId: string): Promise<MessageContact> {
  const { data, error } = await getClient()
    .from('profiles')
    .select('id, username, display_name')
    .eq('id', profileId)
    .single()
  throwOnError(error)
  if (!data) throw new Error('The server did not return this user profile.')
  return messageContact(data)
}

export async function searchMessageContacts(userId: string, searchTerm: string): Promise<MessageContact[]> {
  const term = searchTerm.trim().slice(0, 40)
  if (term.length < 2) return []

  const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`
  const client = getClient()
  const [namesResult, usernamesResult] = await Promise.all([
    client.from('profiles').select('id, username, display_name').ilike('display_name', pattern).neq('id', userId).limit(8),
    client.from('profiles').select('id, username, display_name').ilike('username', pattern).neq('id', userId).limit(8),
  ])
  const names = requireRows<MessageProfileRow>(namesResult.data, namesResult.error)
  const usernames = requireRows<MessageProfileRow>(usernamesResult.data, usernamesResult.error)
  return [...new Map([...names, ...usernames].map((profile) => [profile.id, messageContact(profile)])).values()]
}

export async function sendDirectMessage(userId: string, recipientId: string, body: string): Promise<DirectMessage> {
  const { data, error } = await getClient()
    .from('direct_messages')
    .insert({ sender_id: userId, recipient_id: recipientId, body })
    .select('id, sender_id, recipient_id, body, created_at')
    .single()
  throwOnError(error)
  if (!data) throw new Error('The server did not return the sent message.')
  return directMessage(data)
}

export function subscribeToDirectMessages(
  userId: string,
  onMessage: (message: DirectMessage) => void,
  onConnectionError: (message: string) => void,
) {
  const client = getClient()
  const channel = client.channel(`direct-messages:${userId}`)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'direct_messages',
    }, (payload) => {
      if (isDirectMessageRow(payload.new)
        && (payload.new.sender_id === userId || payload.new.recipient_id === userId)) {
        onMessage(directMessage(payload.new))
      }
    })
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onConnectionError('Live messages are disconnected. Sending still works; refresh to load new messages.')
      }
    })

  return () => { void client.removeChannel(channel) }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isServerProjectFile(value: unknown): value is ServerProjectFile & { project_id: string } {
  return isRecord(value)
    && typeof value.project_id === 'string'
    && typeof value.path === 'string'
    && typeof value.language === 'string'
    && typeof value.content === 'string'
    && (typeof value.updated_by === 'string' || value.updated_by === null)
}

export async function loadProjectFiles(projectId: string): Promise<ServerProjectFile[]> {
  const { data, error } = await getClient()
    .from('project_files')
    .select('path, language, content, updated_by')
    .eq('project_id', projectId)
    .order('path')
  return requireRows<ServerProjectFile>(data, error)
}

export async function saveProjectFile(userId: string, projectId: string, file: Pick<ServerProjectFile, 'path' | 'language' | 'content'>) {
  const { error } = await getClient()
    .from('project_files')
    .upsert(
      { project_id: projectId, path: file.path, language: file.language, content: file.content, updated_by: userId },
      { onConflict: 'project_id,path' },
    )
  throwOnError(error)
}

export async function removeProjectFile(projectId: string, path: string) {
  const { error } = await getClient()
    .from('project_files')
    .delete()
    .eq('project_id', projectId)
    .eq('path', path)
  throwOnError(error)
}

export function subscribeToProjectFiles(
  projectId: string,
  onUpdate: (file: ServerProjectFile) => void,
  onDelete: (path: string) => void,
  onConnectionError: (message: string) => void,
) {
  const client = getClient()
  const channel = client.channel(`project-files:${projectId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'project_files',
      filter: `project_id=eq.${projectId}`,
    }, (payload) => {
      if (payload.eventType === 'DELETE') {
        if (isRecord(payload.old) && typeof payload.old.path === 'string') onDelete(payload.old.path)
        return
      }

      if (isServerProjectFile(payload.new)) {
        onUpdate({
          path: payload.new.path,
          language: payload.new.language,
          content: payload.new.content,
          updated_by: payload.new.updated_by,
        })
      }
    })
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onConnectionError('Live updates are disconnected. Save still works; refresh the workspace to load other changes.')
      }
    })

  return () => { void client.removeChannel(channel) }
}

export async function loadPlatformSnapshot(userId: string): Promise<PlatformSnapshot> {
  const client = getClient()
  const [
    postsResult,
    groupsResult,
    groupMembersResult,
    projectsResult,
    projectMembersResult,
    tasksResult,
    savedPostsResult,
  ] = await Promise.all([
    client.from('posts').select('id, author_id, body, created_at').order('created_at', { ascending: false }).limit(100),
    client.from('groups').select('id, name, description').order('created_at', { ascending: false }).limit(100),
    client.from('group_members').select('group_id, user_id'),
    client.from('projects').select('id, owner_id, name, description, visibility').order('created_at', { ascending: false }).limit(100),
    client.from('project_members').select('project_id, user_id'),
    client.from('project_tasks').select('id, project_id, title, status').order('created_at', { ascending: false }).limit(300),
    client.from('post_saves').select('post_id').eq('user_id', userId),
  ])

  const postRows = requireRows<PostRow>(postsResult.data, postsResult.error)
  const groupRows = requireRows<GroupRow>(groupsResult.data, groupsResult.error)
  const groupMemberRows = requireRows<GroupMemberRow>(groupMembersResult.data, groupMembersResult.error)
  const projectRows = requireRows<ProjectRow>(projectsResult.data, projectsResult.error)
  const projectMemberRows = requireRows<ProjectMemberRow>(projectMembersResult.data, projectMembersResult.error)
  const taskRows = requireRows<TaskRow>(tasksResult.data, tasksResult.error)
  const savedPostRows = requireRows<SavedPostRow>(savedPostsResult.data, savedPostsResult.error)
  let likeRows: LikeRow[] = []
  let commentRows: CommentRow[] = []
  if (postRows.length) {
    const postIds = postRows.map((post) => post.id)
    const [likesResult, commentsResult] = await Promise.all([
      client.from('post_likes').select('post_id, user_id').in('post_id', postIds),
      client.from('comments').select('post_id').in('post_id', postIds),
    ])
    likeRows = requireRows<LikeRow>(likesResult.data, likesResult.error)
    commentRows = requireRows<CommentRow>(commentsResult.data, commentsResult.error)
  }

  const profileIds = [...new Set(postRows.map((post) => post.author_id))]
  let profiles: ProfileRow[] = []
  if (profileIds.length) {
    const { data, error } = await client.from('profiles').select('id, username, display_name').in('id', profileIds)
    profiles = requireRows<ProfileRow>(data, error)
  }
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]))
  const likesByPost = new Map<string, number>()
  const userLikedPosts = new Set<string>()
  const userSavedPosts = new Set(savedPostRows.map((save) => save.post_id))
  for (const like of likeRows) {
    likesByPost.set(like.post_id, (likesByPost.get(like.post_id) ?? 0) + 1)
    if (like.user_id === userId) userLikedPosts.add(like.post_id)
  }
  const commentsByPost = new Map<string, number>()
  for (const comment of commentRows) commentsByPost.set(comment.post_id, (commentsByPost.get(comment.post_id) ?? 0) + 1)
  const projectMemberCounts = new Map<string, number>()
  for (const member of projectMemberRows) projectMemberCounts.set(member.project_id, (projectMemberCounts.get(member.project_id) ?? 0) + 1)
  const groupMemberCounts = new Map<string, number>()
  const joinedGroups = new Set<string>()
  for (const member of groupMemberRows) {
    groupMemberCounts.set(member.group_id, (groupMemberCounts.get(member.group_id) ?? 0) + 1)
    if (member.user_id === userId) joinedGroups.add(member.group_id)
  }
  const tasksByProject = new Map<string, TaskRow[]>()
  for (const task of taskRows) {
    const projectTasks = tasksByProject.get(task.project_id) ?? []
    projectTasks.push(task)
    tasksByProject.set(task.project_id, projectTasks)
  }
  const projectColors = ['orange', 'violet', 'blue']
  const groupColors = ['violet', 'blue', 'orange', 'pink']

  return {
    posts: postRows.map((post) => {
      const author = profilesById.get(post.author_id)
      const name = author?.display_name || 'Builder'
      return {
        id: post.id,
        author: name,
        handle: `@${author?.username || 'builder'}`,
        avatar: initials(name),
        time: relativeTime(post.created_at),
        text: post.body,
        tags: [],
        likes: likesByPost.get(post.id) ?? 0,
        comments: commentsByPost.get(post.id) ?? 0,
        liked: userLikedPosts.has(post.id),
        saved: userSavedPosts.has(post.id),
      }
    }),
    groups: groupRows.map((group, index) => ({
      id: group.id,
      name: group.name,
      initials: initials(group.name),
      members: String(groupMemberCounts.get(group.id) ?? 0),
      color: groupColors[index % groupColors.length],
      joined: joinedGroups.has(group.id),
      topic: group.description || 'A community for builders.',
    })),
    projects: projectRows.map((project, index) => {
      const projectTasks = tasksByProject.get(project.id) ?? []
      const doneTasks = projectTasks.filter((task) => task.status === 'done').length
      return {
        id: project.id,
        name: project.name,
        description: project.description,
        stack: [],
        progress: projectTasks.length ? Math.round((doneTasks / projectTasks.length) * 100) : 0,
        members: projectMemberCounts.get(project.id) ?? 0,
        color: projectColors[index % projectColors.length],
        editable: project.owner_id === userId || projectMemberRows.some((member) => member.project_id === project.id && member.user_id === userId),
        joinable: project.visibility === 'public' && !projectMemberRows.some((member) => member.project_id === project.id && member.user_id === userId),
      }
    }),
    tasks: taskRows.map((task) => ({
      id: task.id,
      title: task.title,
      done: task.status === 'done',
      projectId: task.project_id,
    })),
  }
}

export async function createServerPost(userId: string, body: string) {
  const client = getClient()
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('username, display_name')
    .eq('id', userId)
    .single()
  throwOnError(profileError)
  if (!profile) throw new Error('Could not load your profile before publishing.')

  const { data, error } = await client
    .from('posts')
    .insert({ author_id: userId, body, visibility: 'public' })
    .select('id, author_id, group_id, body, visibility, created_at, updated_at')
    .single()
  throwOnError(error)
  if (!data) throw new Error('The server did not return the published post.')

  return {
    id: data.id,
    author: profile.display_name,
    handle: `@${profile.username}`,
    avatar: initials(profile.display_name),
    time: 'just now',
    text: data.body,
    tags: [],
    likes: 0,
    comments: 0,
  } satisfies PlatformPost
}

export async function createServerProject(ownerId: string, name: string, description: string) {
  const { data, error } = await getClient()
    .from('projects')
    .insert({ owner_id: ownerId, name, description, visibility: 'private' })
    .select('id, owner_id, name, description, visibility, created_at, updated_at')
    .single()
  throwOnError(error)
  if (!data) throw new Error('The server did not return the created project.')
  return {
    id: data.id,
    name: data.name,
    description: data.description,
    stack: [],
    progress: 0,
    members: 1,
    color: 'orange',
    editable: true,
    joinable: false,
  } satisfies PlatformProject
}

export async function joinServerProject(userId: string, projectId: string) {
  const { error } = await getClient().from('project_members').insert({
    project_id: projectId,
    user_id: userId,
    role: 'member',
  })
  throwOnError(error)
}

export async function createServerGroup(ownerId: string, name: string, description: string) {
  const { data, error } = await getClient()
    .from('groups')
    .insert({ owner_id: ownerId, name, description, visibility: 'public' })
    .select('id, owner_id, name, description, visibility, created_at, updated_at')
    .single()
  throwOnError(error)
  if (!data) throw new Error('The server did not return the created group.')
  return {
    id: data.id,
    name: data.name,
    initials: initials(data.name),
    members: '1',
    color: 'orange',
    joined: true,
    topic: data.description || 'A community for builders.',
  } satisfies PlatformGroup
}

export async function setServerGroupMembership(userId: string, groupId: string, joined: boolean) {
  const client = getClient()
  if (joined) {
    const { error } = await client.from('group_members').insert({ group_id: groupId, user_id: userId, role: 'member' })
    throwOnError(error)
    return
  }

  const { error } = await client.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId)
  throwOnError(error)
}

export async function setServerPostLike(userId: string, postId: string, liked: boolean) {
  const client = getClient()
  if (liked) {
    const { error } = await client.from('post_likes').insert({ post_id: postId, user_id: userId })
    throwOnError(error)
    return
  }

  const { error } = await client.from('post_likes').delete().eq('post_id', postId).eq('user_id', userId)
  throwOnError(error)
}

export async function setServerPostSave(userId: string, postId: string, saved: boolean) {
  const client = getClient()
  if (saved) {
    const { error } = await client.from('post_saves').insert({ post_id: postId, user_id: userId })
    throwOnError(error)
    return
  }

  const { error } = await client.from('post_saves').delete().eq('post_id', postId).eq('user_id', userId)
  throwOnError(error)
}

export async function createServerTask(userId: string, projectId: string, title: string) {
  const { data, error } = await getClient()
    .from('project_tasks')
    .insert({ project_id: projectId, created_by: userId, title, status: 'todo' })
    .select('id, project_id, created_by, assignee_id, title, description, status, due_at, created_at, updated_at')
    .single()
  throwOnError(error)
  if (!data) throw new Error('The server did not return the created task.')
  return { id: data.id, title: data.title, done: false, projectId: data.project_id } satisfies PlatformTask
}

export async function setServerTaskDone(taskId: string, done: boolean) {
  const { error } = await getClient()
    .from('project_tasks')
    .update({ status: done ? 'done' : 'todo' })
    .eq('id', taskId)
    .select('id')
    .single()
  throwOnError(error)
}
