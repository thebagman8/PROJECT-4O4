import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  ArrowUpRight, Bell, Bookmark, Bot, Check, ChevronDown,
  ChevronRight, CircleDot, Compass, FolderKanban, Grid2X2, Heart, Home,
  Layers3, LoaderCircle, Menu, MessageCircle, MoreHorizontal, Plus, RefreshCw, Rocket, Search, Send,
  Settings, Sparkles, Users, X, Zap,
} from 'lucide-react'
import AuthScreen from './AuthScreen'
import { listenForDesktopAuthLinks } from './lib/desktopAuthLinks'
import {
  createServerGroup, createServerPost, createServerProject, createServerTask, joinServerProject,
  loadDirectMessageSnapshot, loadMessageContact, loadPlatformSnapshot, searchMessageContacts,
  sendDirectMessage, setServerGroupMembership, setServerPostLike, setServerPostSave, setServerTaskDone,
  subscribeToDirectMessages, type DirectMessage, type MessageContact,
  type PlatformGroup as Group, type PlatformPost as Post, type PlatformProject as Project,
  type PlatformTask as Task,
} from './lib/platformData'
import { supabaseClient, supabaseConfigError } from './lib/supabase'
import './App.css'

const CodeWorkspace = lazy(() => import('./CodeWorkspace'))

type View = 'Home' | 'Discover' | 'Feed' | 'Groups' | 'Messages' | 'Team Up' | 'Projects' | 'Workspace' | 'AI Studio'
type Message = {
  id: string
  chat: string
  author: string
  text: string
  time: string
  senderId?: string
  createdAt?: string
}

function toAppMessage(message: DirectMessage, userId: string, userName: string, contacts: MessageContact[]): Message {
  const isOwnMessage = message.senderId === userId
  const chat = isOwnMessage ? message.recipientId : message.senderId
  const createdAt = message.createdAt
  return {
    id: message.id,
    chat,
    author: isOwnMessage ? userName : contacts.find((contact) => contact.id === chat)?.name ?? 'Builder',
    text: message.body,
    time: new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(createdAt)),
    senderId: message.senderId,
    createdAt,
  }
}

function mergeMessages(current: Message[], incoming: Message[]) {
  const messagesById = new Map(current.map((message) => [message.id, message]))
  incoming.forEach((message) => messagesById.set(message.id, message))
  return [...messagesById.values()].sort((left, right) => {
    if (!left.createdAt || !right.createdAt) return 0
    return Date.parse(left.createdAt) - Date.parse(right.createdAt)
  })
}

function mergeMessageContacts(current: MessageContact[], incoming: MessageContact[]) {
  return [...new Map([...incoming, ...current].map((contact) => [contact.id, contact])).values()]
}

const initialPosts: Post[] = [
  {
    id: 'post-orbit',
    author: 'Daniel Cohen',
    handle: '@danielbuilds',
    avatar: 'DC',
    time: '18 min ago',
    text: 'Just shipped the first real-time collaboration layer for Orbit. Live cursors, shared terminals, and presence — all in one workspace. The tiny details make it feel like magic.',
    tags: ['BuildInPublic', 'Realtime'],
    likes: 248,
    comments: 32,
  },
  {
    id: 'post-maya',
    author: 'Maya Levi',
    handle: '@maya_ai',
    avatar: 'ML',
    time: '1 hour ago',
    text: 'Looking for a frontend developer to join a small team building an open-source AI code review tool. React and TypeScript welcome. Remote-friendly, building in public.',
    tags: ['TeamUp', 'OpenSource'],
    likes: 96,
    comments: 18,
  },
  {
    id: 'post-sam',
    author: 'Sam Rivera',
    handle: '@sam.codes',
    avatar: 'SR',
    time: '3 hours ago',
    text: 'A reminder that your first version is allowed to be a little weird. Ship the thing, learn from real people, then make it beautiful.',
    tags: ['MakerMindset'],
    likes: 72,
    comments: 9,
  },
]

const initialGroups: Group[] = [
  { id: 'ai-builders', name: 'AI Builders', initials: 'AI', members: '12.4k', color: 'violet', topic: 'Agents, models & the future of work' },
  { id: 'react-israel', name: 'React Israel', initials: 'RI', members: '8.1k', color: 'blue', topic: 'A home for the React community' },
  { id: 'indie-games', name: 'Indie Games', initials: 'IG', members: '5.8k', color: 'orange', topic: 'Small teams, worlds without limits' },
  { id: 'design-engineering', name: 'Design Engineering', initials: 'DE', members: '3.2k', color: 'pink', topic: 'Where pixels meet production' },
]

const initialProjects: Project[] = [
  { id: 'orbit', name: 'Orbit', description: 'A calmer, more connected workspace for teams building in public.', stack: ['React', 'WebSockets', 'Figma'], progress: 72, members: 6, color: 'orange' },
  { id: 'mosaic', name: 'Mosaic AI', description: 'Open-source code review that gets better with every team.', stack: ['TypeScript', 'AI', 'Open source'], progress: 46, members: 4, color: 'violet' },
  { id: 'northstar', name: 'Northstar', description: 'Turn ambitious ideas into small, shippable steps.', stack: ['Next.js', 'Productivity'], progress: 28, members: 3, color: 'blue' },
]

const initialTasks: Task[] = [
  { id: 'task-1', title: 'Review the latest pull request', done: false },
  { id: 'task-2', title: 'Share the weekly build update', done: true },
  { id: 'task-3', title: 'Sketch the onboarding flow', done: false },
]

const initialMessages: Message[] = [
  { id: 'message-1', chat: 'maya', author: 'Maya', text: 'Hey Alex! Saw your project update — the collaboration idea is really interesting.', time: '10:24' },
  { id: 'message-2', chat: 'maya', author: 'Alex', text: 'Thanks! We are looking for a couple of early builders to shape the first workspace.', time: '10:28' },
  { id: 'message-3', chat: 'maya', author: 'Maya', text: 'I would love to take a look. What are you building it with?', time: '10:31' },
]

const navigation: { label: View; icon: typeof Home }[] = [
  { label: 'Home', icon: Home },
  { label: 'Discover', icon: Compass },
  { label: 'Feed', icon: Grid2X2 },
  { label: 'Groups', icon: Users },
  { label: 'Messages', icon: MessageCircle },
  { label: 'Team Up', icon: Zap },
  { label: 'Projects', icon: FolderKanban },
  { label: 'Workspace', icon: Layers3 },
  { label: 'AI Studio', icon: Bot },
]

const pageCopy: Record<View, { eyebrow: string; title: string; description: string }> = {
  Home: { eyebrow: 'YOUR BUILDER HQ', title: 'Good things happen when we build.', description: 'Your people, projects, and next big idea — all in one place.' },
  Discover: { eyebrow: 'FIND YOUR PEOPLE', title: 'Find your next thing.', description: 'Meet ambitious builders, explore communities, and find a project worth joining.' },
  Feed: { eyebrow: 'BUILD IN PUBLIC', title: 'The work behind the work.', description: 'Small wins, big ideas, and everything the community is making.' },
  Groups: { eyebrow: 'BETTER TOGETHER', title: 'Find your people.', description: 'Join a community, share what you know, and make something with your people.' },
  Messages: { eyebrow: 'YOUR INBOX', title: 'Good ideas start here.', description: 'A thoughtful space for the conversations that move projects forward.' },
  'Team Up': { eyebrow: 'MAKE IT A TEAM', title: 'Your next collaborator is here.', description: 'Find people who care about the same problems you do.' },
  Projects: { eyebrow: 'IDEAS IN MOTION', title: 'Make the idea real.', description: 'A home for the projects you are proud to build.' },
  Workspace: { eyebrow: 'YOUR WORKBENCH', title: 'Make progress together.', description: 'Edit project files with Monaco, then save them on this device or sync a shared project.' },
  'AI Studio': { eyebrow: 'A NEW KIND OF TEAMMATE', title: 'AI, with you in control.', description: 'Shape how thoughtful AI tools fit into your work.' },
}

function readStored<T>(key: string, fallback: T, isValid: (value: unknown) => value is T): T {
  try {
    const saved = localStorage.getItem(key)
    if (!saved) return fallback
    const parsed: unknown = JSON.parse(saved)
    if (isValid(parsed)) return parsed
    console.warn(`Ignoring invalid saved ${key} data.`)
  } catch (error) {
    console.warn(`Could not read saved ${key} data.`, error)
  }
  return fallback
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isArrayOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(isItem)
}

function isPost(value: unknown): value is Post {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.author === 'string'
    && typeof value.handle === 'string'
    && typeof value.avatar === 'string'
    && typeof value.time === 'string'
    && typeof value.text === 'string'
    && Array.isArray(value.tags) && value.tags.every((tag) => typeof tag === 'string')
    && typeof value.likes === 'number'
    && typeof value.comments === 'number'
}

function isGroup(value: unknown): value is Group {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.initials === 'string'
    && typeof value.members === 'string'
    && typeof value.color === 'string'
    && typeof value.topic === 'string'
}

function isProject(value: unknown): value is Project {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.description === 'string'
    && Array.isArray(value.stack) && value.stack.every((tag) => typeof tag === 'string')
    && typeof value.progress === 'number'
    && typeof value.members === 'number'
    && typeof value.color === 'string'
}

function isTask(value: unknown): value is Task {
  return isRecord(value) && typeof value.id === 'string' && typeof value.title === 'string' && typeof value.done === 'boolean'
}

function isMessage(value: unknown): value is Message {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.chat === 'string'
    && typeof value.author === 'string'
    && typeof value.text === 'string'
    && typeof value.time === 'string'
}

function writeStored(key: string, value: unknown, onError: () => void) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.error(`Could not save ${key} data.`, error)
    onError()
  }
}

function getStorageKey(name: string, userId?: string) {
  return userId ? `p404-user-${userId}-${name}` : `p404-${name}`
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unexpected server error.'
}

function App() {
  const [activeView, setActiveView] = useState<View>('Home')
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(Boolean(supabaseClient))
  const [authError, setAuthError] = useState('')
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [persistScope, setPersistScope] = useState<string | null>(() => supabaseClient ? null : 'local')
  const storageScopeRef = useRef<string | null>(supabaseClient ? null : 'local')
  const [cloudLoading, setCloudLoading] = useState(false)
  const [cloudError, setCloudError] = useState('')
  const [cloudRetry, setCloudRetry] = useState(0)
  const [isRtl, setIsRtl] = useState(false)
  const [search, setSearch] = useState('')
  const [composer, setComposer] = useState('')
  const [posts, setPosts] = useState<Post[]>(() => readStored(getStorageKey('posts'), initialPosts, (value): value is Post[] => isArrayOf(value, isPost)))
  const [groups, setGroups] = useState<Group[]>(() => readStored(getStorageKey('groups'), initialGroups, (value): value is Group[] => isArrayOf(value, isGroup)))
  const [projects, setProjects] = useState<Project[]>(() => readStored(getStorageKey('projects'), initialProjects, (value): value is Project[] => isArrayOf(value, isProject)))
  const [tasks, setTasks] = useState<Task[]>(() => readStored(getStorageKey('tasks'), initialTasks, (value): value is Task[] => isArrayOf(value, isTask)))
  const [messages, setMessages] = useState<Message[]>(() => readStored(getStorageKey('messages'), initialMessages, (value): value is Message[] => isArrayOf(value, isMessage)))
  const [messageContacts, setMessageContacts] = useState<MessageContact[]>([])
  const [messagesLoading, setMessagesLoading] = useState(Boolean(supabaseClient))
  const [messageError, setMessageError] = useState('')
  const [messageSearchOpen, setMessageSearchOpen] = useState(false)
  const [contactSearch, setContactSearch] = useState('')
  const [contactResults, setContactResults] = useState<MessageContact[]>([])
  const [contactSearchLoading, setContactSearchLoading] = useState(false)
  const [activeProjectId, setActiveProjectId] = useState(initialProjects[0].id)
  const [joiningProjectId, setJoiningProjectId] = useState('')
  const [appliedOpportunities, setAppliedOpportunities] = useState<string[]>([])
  const [selectedChat, setSelectedChat] = useState(supabaseClient ? '' : 'maya')
  const [messageDraft, setMessageDraft] = useState('')
  const [taskDraft, setTaskDraft] = useState('')
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [createDialog, setCreateDialog] = useState<'project' | 'group' | null>(null)
  const [createName, setCreateName] = useState('')
  const [createDescription, setCreateDescription] = useState('')
  const [commandOpen, setCommandOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [commandQuery, setCommandQuery] = useState('')

  function loadStorageScope(userId?: string) {
    const scope = userId ?? 'local'
    if (storageScopeRef.current === scope) return
    storageScopeRef.current = scope
    setPosts(userId ? [] : readStored(getStorageKey('posts'), initialPosts, (value): value is Post[] => isArrayOf(value, isPost)))
    setGroups(userId ? [] : readStored(getStorageKey('groups'), initialGroups, (value): value is Group[] => isArrayOf(value, isGroup)))
    setProjects(userId ? [] : readStored(getStorageKey('projects'), initialProjects, (value): value is Project[] => isArrayOf(value, isProject)))
    setTasks(userId ? [] : readStored(getStorageKey('tasks'), initialTasks, (value): value is Task[] => isArrayOf(value, isTask)))
    setMessages(userId
      ? []
      : readStored(getStorageKey('messages'), initialMessages, (value): value is Message[] => isArrayOf(value, isMessage)))
    setMessageContacts([])
    setMessagesLoading(Boolean(userId && supabaseClient))
    setMessageError('')
    setMessageSearchOpen(false)
    setContactSearch('')
    setContactResults([])
    setSelectedChat(userId ? '' : 'maya')
    setPersistScope(scope)
  }

  useEffect(() => {
    if (!supabaseClient) return

    let mounted = true
    let receivedAuthEvent = false
    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((event, nextSession) => {
      receivedAuthEvent = true
      if (mounted) {
        const scopeChanged = storageScopeRef.current !== (nextSession?.user.id ?? 'local')
        setSession(nextSession)
        loadStorageScope(nextSession?.user.id)
        setPasswordRecovery(event === 'PASSWORD_RECOVERY')
        setAuthError('')
        setCloudError('')
        if (scopeChanged) setCloudLoading(Boolean(nextSession))
        setAuthLoading(false)
      }
    })

    void supabaseClient.auth.getSession().then(({ data, error }) => {
      if (!mounted) return
      if (error) {
        setAuthError(error.message)
      } else if (!receivedAuthEvent) {
        const scopeChanged = storageScopeRef.current !== (data.session?.user.id ?? 'local')
        setSession(data.session)
        loadStorageScope(data.session?.user.id)
        if (scopeChanged) setCloudLoading(Boolean(data.session))
      }
      setAuthLoading(false)
    }).catch((error: unknown) => {
      if (!mounted) return
      setAuthError(error instanceof Error ? error.message : 'Could not load your account session.')
      loadStorageScope()
      setAuthLoading(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let active = true
    let unlisten: (() => void) | undefined
    void listenForDesktopAuthLinks((message) => {
      if (active) setAuthError(message)
    }).then((stopListening) => {
      if (active) unlisten = stopListening
      else stopListening()
    }).catch((error: unknown) => {
      if (!active) return
      console.error('Could not register desktop authentication links.', error)
      setAuthError(getErrorMessage(error))
    })
    return () => {
      active = false
      unlisten?.()
    }
  }, [])

  const storageUserId = session?.user.id
  const activeStorageScope = storageUserId ?? 'local'
  useEffect(() => {
    if (session && supabaseClient) return
    if (persistScope !== activeStorageScope) return
    writeStored(getStorageKey('posts', storageUserId), posts, () => setNotice('Could not save your updates in this browser.'))
  }, [activeStorageScope, persistScope, posts, session, storageUserId])
  useEffect(() => {
    if (session && supabaseClient) return
    if (persistScope !== activeStorageScope) return
    writeStored(getStorageKey('groups', storageUserId), groups, () => setNotice('Could not save your communities in this browser.'))
  }, [activeStorageScope, groups, persistScope, session, storageUserId])
  useEffect(() => {
    if (session && supabaseClient) return
    if (persistScope !== activeStorageScope) return
    writeStored(getStorageKey('projects', storageUserId), projects, () => setNotice('Could not save your projects in this browser.'))
  }, [activeStorageScope, persistScope, projects, session, storageUserId])
  useEffect(() => {
    if (session && supabaseClient) return
    if (persistScope !== activeStorageScope) return
    writeStored(getStorageKey('tasks', storageUserId), tasks, () => setNotice('Could not save your tasks in this browser.'))
  }, [activeStorageScope, persistScope, session, storageUserId, tasks])
  useEffect(() => {
    if (session && supabaseClient) return
    if (persistScope !== activeStorageScope) return
    writeStored(getStorageKey('messages', storageUserId), messages, () => setNotice('Could not save your messages in this browser.'))
  }, [activeStorageScope, messages, persistScope, session, storageUserId])
  useEffect(() => {
    if (!supabaseClient || !storageUserId) return
    let active = true
    void loadPlatformSnapshot(storageUserId).then((snapshot) => {
      if (!active) return
      setPosts(snapshot.posts)
      setGroups(snapshot.groups)
      setProjects(snapshot.projects)
      setTasks(snapshot.tasks)
      setCloudError('')
    }).catch((error: unknown) => {
      if (!active) return
      console.error('Could not load account data from Supabase.', error)
      setCloudError(getErrorMessage(error))
    }).finally(() => {
      if (active) setCloudLoading(false)
    })
    return () => { active = false }
  }, [cloudRetry, storageUserId])
  useEffect(() => { document.documentElement.dir = isRtl ? 'rtl' : 'ltr' }, [isRtl])
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timeout)
  }, [notice])
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandQuery('')
        setCommandOpen((open) => !open)
      }
      if (event.key === 'Escape') {
        setCommandOpen(false)
        setCommandQuery('')
        setCreateDialog(null)
        setCreateMenuOpen(false)
        setNotificationsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const filteredPosts = useMemo(() => {
    const query = search.trim().toLowerCase()
    return query ? posts.filter((post) => `${post.author} ${post.handle} ${post.text} ${post.tags.join(' ')}`.toLowerCase().includes(query)) : posts
  }, [posts, search])
  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase()
    return query ? projects.filter((project) => `${project.name} ${project.description} ${project.stack.join(' ')}`.toLowerCase().includes(query)) : projects
  }, [projects, search])
  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase()
    return query ? groups.filter((group) => `${group.name} ${group.topic}`.toLowerCase().includes(query)) : groups
  }, [groups, search])
  const completedTasks = tasks.filter((task) => task.done).length
  const activeChatMessages = messages.filter((message) => message.chat === selectedChat)
  const visibleChatMessages = activeChatMessages.filter((message) => message.text.toLowerCase().includes(search.trim().toLowerCase()))
  const activeProject = projects.find((project) => project.id === activeProjectId) ?? projects[0]
  const activeMessageContact = messageContacts.find((contact) => contact.id === selectedChat)
  const cloudMessagesEnabled = Boolean(session && supabaseClient)
  const commandMatches = navigation.filter(({ label }) => label.toLowerCase().includes(commandQuery.trim().toLowerCase()))
  const metadataDisplayName = session?.user.user_metadata.display_name
  const currentUserName = (typeof metadataDisplayName === 'string' && metadataDisplayName.trim())
    || session?.user.email?.split('@')[0]
    || 'Alex Morgan'
  const currentUserHandle = session?.user.email ? `@${session.user.email.split('@')[0]}` : '@alexmorgan'
  const currentUserInitials = currentUserName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'BU'

  const flash = useCallback((message: string) => setNotice(message), [])

  useEffect(() => {
    if (!session || !supabaseClient || !storageUserId) return

    let active = true
    const unsubscribe = subscribeToDirectMessages(storageUserId, (serverMessage) => {
      const contactId = serverMessage.senderId === storageUserId ? serverMessage.recipientId : serverMessage.senderId
      void loadMessageContact(contactId).then((contact) => {
        if (!active) return
        setMessageContacts((current) => mergeMessageContacts(current, [contact]))
        setMessages((current) => mergeMessages(current, [
          toAppMessage(serverMessage, storageUserId, currentUserName, [contact]),
        ]))
        setSelectedChat((current) => current || contactId)
      }).catch((error: unknown) => {
        if (active) {
          console.error('Could not load the sender profile for a new message.', error)
          setMessageError('A new message arrived, but its sender profile could not be loaded.')
        }
      })
    }, (error) => {
      if (active) setMessageError(error)
    })

    void loadDirectMessageSnapshot(storageUserId).then((snapshot) => {
      if (!active) return
      setMessageContacts((current) => mergeMessageContacts(current, snapshot.contacts))
      setMessages((current) => mergeMessages(
        current,
        snapshot.messages.map((message) => toAppMessage(message, storageUserId, currentUserName, snapshot.contacts)),
      ))
      setSelectedChat((selected) => selected || snapshot.contacts[0]?.id || '')
    }).catch((error: unknown) => {
      if (active) {
        console.error('Could not load direct messages.', error)
        setMessageError(`Could not load your messages: ${getErrorMessage(error)}`)
      }
    }).finally(() => {
      if (active) setMessagesLoading(false)
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [currentUserName, session, storageUserId])

  useEffect(() => {
    if (!session || !supabaseClient || !storageUserId || !messageSearchOpen) return
    const term = contactSearch.trim()
    if (term.length < 2) return

    let active = true
    const timeout = window.setTimeout(() => {
      setContactSearchLoading(true)
      void searchMessageContacts(storageUserId, term).then((results) => {
        if (active) setContactResults(results)
      }).catch((error: unknown) => {
        if (active) {
          console.error('Could not search message recipients.', error)
          setContactResults([])
          setMessageError(`Could not search members: ${getErrorMessage(error)}`)
        }
      }).finally(() => {
        if (active) setContactSearchLoading(false)
      })
    }, 250)

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [contactSearch, messageSearchOpen, session, storageUserId])

  async function signOut() {
    if (!supabaseClient) {
      flash('You are using the local preview. No account is signed in.')
      return
    }
    const { error } = await supabaseClient.auth.signOut()
    if (error) {
      console.error('Could not sign out.', error)
      flash('Could not sign out. Please try again.')
    } else {
      flash('You have been signed out.')
    }
  }

  async function publishPost(event?: FormEvent) {
    event?.preventDefault()
    const text = composer.trim()
    if (!text) return

    if (session && supabaseClient) {
      try {
        const post = await createServerPost(session.user.id, text)
        setPosts((current) => [post, ...current])
        setComposer('')
        flash('Your update is live.')
      } catch (error) {
        console.error('Could not publish the post to Supabase.', error)
        flash(`Could not publish your update: ${getErrorMessage(error)}`)
      }
      return
    }

    setPosts((current) => [{
      id: crypto.randomUUID(),
      author: currentUserName,
      handle: currentUserHandle,
      avatar: currentUserInitials,
      time: 'just now',
      text,
      tags: ['BuildInPublic'],
      likes: 0,
      comments: 0,
    }, ...current])
    setComposer('')
    flash('Your update is live.')
  }

  async function toggleLike(id: string) {
    const post = posts.find((item) => item.id === id)
    if (!post) return
    const liked = !post.liked

    if (session && supabaseClient) {
      try {
        await setServerPostLike(session.user.id, id, liked)
      } catch (error) {
        console.error('Could not update the post like.', error)
        flash(`Could not update your like: ${getErrorMessage(error)}`)
        return
      }
    }

    setPosts((current) => current.map((post) => post.id === id
      ? { ...post, liked, likes: Math.max(0, post.likes + (liked ? 1 : -1)) }
      : post))
  }

  async function toggleSave(id: string) {
    const post = posts.find((item) => item.id === id)
    if (!post) return
    const saved = !post.saved
    if (session && supabaseClient) {
      try {
        await setServerPostSave(session.user.id, id, saved)
      } catch (error) {
        console.error('Could not update the saved post in Supabase.', error)
        flash(`Could not update saved posts: ${getErrorMessage(error)}`)
        return
      }
    }
    setPosts((current) => current.map((item) => item.id === id ? { ...item, saved } : item))
    flash(saved ? 'Saved for later.' : 'Removed from your saved posts.')
  }

  async function copyPostLink(id: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#${id}`)
      flash('Post link copied to clipboard.')
    } catch (error) {
      console.error('Could not copy the post link.', error)
      flash('Clipboard access is unavailable. Copy the page URL to share this post.')
    }
  }

  function openCreate(kind: 'project' | 'group') {
    setCreateName('')
    setCreateDescription('')
    setCreateDialog(kind)
    setCreateMenuOpen(false)
  }

  async function createItem(event: FormEvent) {
    event.preventDefault()
    const name = createName.trim()
    if (!name) return
    const description = createDescription.trim()

    if (createDialog === 'project') {
      if (session && supabaseClient) {
        try {
          const project = await createServerProject(session.user.id, name, description || 'A new idea, ready to take shape.')
          setProjects((current) => [project, ...current])
          setActiveProjectId(project.id)
          setActiveView('Projects')
          flash(`${name} is ready for its first step.`)
          setCreateDialog(null)
        } catch (error) {
          console.error('Could not create the project in Supabase.', error)
          flash(`Could not create the project: ${getErrorMessage(error)}`)
        }
        return
      }

      const id = crypto.randomUUID()
      setProjects((current) => [{
        id,
        name,
        description: description || 'A new idea, ready to take shape.',
        stack: ['New project'],
        progress: 0,
        members: 1,
        color: 'orange',
      }, ...current])
      setActiveProjectId(id)
      setActiveView('Projects')
      flash(`${name} is ready for its first step.`)
    } else if (createDialog === 'group') {
      if (session && supabaseClient) {
        try {
          const group = await createServerGroup(session.user.id, name, description || 'A new community for builders.')
          setGroups((current) => [group, ...current])
          setActiveView('Groups')
          flash(`${name} is now your new community.`)
          setCreateDialog(null)
        } catch (error) {
          console.error('Could not create the community in Supabase.', error)
          flash(`Could not create the community: ${getErrorMessage(error)}`)
        }
        return
      }

      setGroups((current) => [{
        id: crypto.randomUUID(),
        name,
        initials: name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase(),
        members: '1',
        color: 'orange',
        joined: true,
        topic: description || 'A new community for builders.',
      }, ...current])
      setActiveView('Groups')
      flash(`${name} is now your new community.`)
    }
    setCreateDialog(null)
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault()
    const text = messageDraft.trim()
    if (!text) return
    if (session && supabaseClient) {
      if (!selectedChat) {
        flash('Choose a member to start a conversation.')
        return
      }
      try {
        const message = await sendDirectMessage(session.user.id, selectedChat, text)
        setMessages((current) => mergeMessages(current, [
          toAppMessage(message, session.user.id, currentUserName, messageContacts),
        ]))
        setMessageDraft('')
      } catch (error) {
        console.error('Could not send direct message.', error)
        flash(`Could not send the message: ${getErrorMessage(error)}`)
      }
      return
    }

    setMessages((current) => [...current, {
      id: crypto.randomUUID(),
      chat: selectedChat,
      author: 'Alex',
      text,
      time: new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date()),
    }])
    setMessageDraft('')
  }

  async function addTask(event: FormEvent) {
    event.preventDefault()
    const title = taskDraft.trim()
    if (!title) return

    if (session && supabaseClient) {
      if (!activeProject) {
        flash('Create a project before adding a shared task.')
        return
      }
      try {
        const task = await createServerTask(session.user.id, activeProject.id, title)
        setTasks((current) => [task, ...current])
        setTaskDraft('')
      } catch (error) {
        console.error('Could not create the task in Supabase.', error)
        flash(`Could not add the task: ${getErrorMessage(error)}`)
      }
      return
    }

    setTasks((current) => [...current, { id: crypto.randomUUID(), title, done: false }])
    setTaskDraft('')
  }

  async function toggleTask(task: Task) {
    const done = !task.done
    if (session && supabaseClient) {
      try {
        await setServerTaskDone(task.id, done)
      } catch (error) {
        console.error('Could not update the task in Supabase.', error)
        flash(`Could not update the task: ${getErrorMessage(error)}`)
        return
      }
    }
    setTasks((current) => current.map((item) => item.id === task.id ? { ...item, done } : item))
  }

  async function toggleGroupMembership(group: Group) {
    const joined = !group.joined
    if (session && supabaseClient) {
      try {
        await setServerGroupMembership(session.user.id, group.id, joined)
      } catch (error) {
        console.error('Could not update the community membership in Supabase.', error)
        flash(`Could not update membership: ${getErrorMessage(error)}`)
        return
      }
    }

    setGroups((current) => current.map((item) => item.id === group.id
      ? { ...item, joined, members: String(Math.max(0, (Number(item.members) || 0) + (joined ? 1 : -1))) }
      : item))
    flash(joined ? `Welcome to ${group.name}.` : `You left ${group.name}.`)
  }

  function changeView(view: View) {
    setActiveView(view)
    setSearch('')
    setMenuOpen(false)
    setCommandOpen(false)
  }

  function renderComposer() {
    return (
      <form className="composer card" onSubmit={publishPost}>
        <span className="avatar avatar-alex">{currentUserInitials}</span>
        <div className="composer-body">
          <textarea value={composer} onChange={(event) => setComposer(event.target.value)} placeholder="What are you building today?" rows={2} maxLength={5000} aria-label="Write a community update" />
          <div className="composer-actions">
            <span className="composer-prompt"><Sparkles size={14} /> Share a small win. Inspire someone.</span>
            <button className="button button-primary button-small" disabled={!composer.trim()} type="submit"><Send size={14} /> Publish</button>
          </div>
        </div>
      </form>
    )
  }

  function renderPosts(limit?: number) {
    const visiblePosts = limit ? filteredPosts.slice(0, limit) : filteredPosts
    if (visiblePosts.length === 0) return <div className="empty-state card"><Search size={22} /><strong>No updates found</strong><span>Try another search or start the conversation.</span></div>
    return (
      <div className="post-list">
        {visiblePosts.map((post) => (
          <article className="post card" id={post.id} key={post.id}>
            <span className={`avatar ${post.handle === currentUserHandle ? 'avatar-alex' : `avatar-${post.avatar.toLowerCase()}`}`}>{post.avatar}</span>
            <div className="post-content">
              <div className="post-meta">
                <div><strong>{post.author}</strong><span>{post.handle} <i /> {post.time}</span></div>
                <button className="icon-quiet" aria-label="More post options" onClick={() => flash('More post actions are coming soon.')}><MoreHorizontal size={19} /></button>
              </div>
              <p>{post.text}</p>
              <div className="tags">{post.tags.map((tag) => <button key={tag} onClick={() => setSearch(tag)}>#{tag}</button>)}</div>
                <div className="post-actions">
                  <button className={post.liked ? 'is-liked' : ''} onClick={() => void toggleLike(post.id)} aria-label={`${post.liked ? 'Unlike' : 'Like'} post`}><Heart size={16} fill={post.liked ? 'currentColor' : 'none'} /> {post.likes}</button>
                  <button onClick={() => flash('Replies are coming to the community feed soon.')}><MessageCircle size={16} /> {post.comments}</button>
                  <button onClick={() => void copyPostLink(post.id)} aria-label="Share post"><ArrowUpRight size={16} /></button>
                  <button className={`save-action ${post.saved ? 'is-saved' : ''}`} onClick={() => void toggleSave(post.id)} aria-label={post.saved ? 'Remove bookmark' : 'Save post'}><Bookmark size={16} fill={post.saved ? 'currentColor' : 'none'} /></button>
                </div>
            </div>
          </article>
        ))}
      </div>
    )
  }

  function renderProjectCards(compact = false) {
    if (!filteredProjects.length) return <div className="empty-state card"><FolderKanban size={22} /><strong>No matching projects</strong><span>Create your first project and bring the idea to life.</span></div>
    return (
      <div className={compact ? 'project-grid compact-grid' : 'project-grid'}>
        {filteredProjects.map((project, index) => (
          <article className={`project-card card project-${project.color}`} key={project.id}>
            <div className="project-card-top">
              <span className="project-glyph"><span>{project.name.slice(0, 1).toUpperCase()}</span></span>
              <button className="icon-quiet" aria-label={`More ${project.name} options`} onClick={() => flash('Project actions are coming soon.')}><MoreHorizontal size={18} /></button>
            </div>
            <div className="project-copy"><h3>{project.name}</h3><p>{project.description}</p></div>
            <div className="project-tags">{project.stack.map((item) => <span key={item}>{item}</span>)}</div>
            <div className="project-progress"><div><span>Progress</span><strong>{project.progress}%</strong></div><div className="progress-track"><span style={{ width: `${project.progress}%` }} /></div></div>
            <div className="project-footer"><span className="member-stack"><i>AM</i><i>{project.members > 1 ? 'DC' : '+'}</i></span><span>{project.members} builders</span><button onClick={() => { setActiveProjectId(project.id); changeView('Workspace') }}>Open <ArrowUpRight size={14} /></button></div>
            {index === 0 && activeView === 'Home' && <span className="project-status"><CircleDot size={11} /> In progress</span>}
          </article>
        ))}
      </div>
    )
  }

  function renderGroups() {
    if (!filteredGroups.length) return <div className="empty-state card"><Users size={22} /><strong>No communities found</strong><span>Try a different search, or make a space for your people.</span></div>
    return (
      <div className="group-grid">
        {filteredGroups.map((group) => (
          <article className="community-card card" key={group.id}>
            <div className={`community-mark mark-${group.color}`}>{group.initials}</div>
            <div className="community-info"><h3>{group.name}</h3><span><Users size={13} /> {group.members} builders</span></div>
            <p>{group.topic}</p>
            <button className={group.joined ? 'button button-joined' : 'button button-secondary'} onClick={() => void toggleGroupMembership(group)}>{group.joined ? <><Check size={14} /> Joined</> : <><Plus size={14} /> Join community</>}</button>
          </article>
        ))}
      </div>
    )
  }

  function renderTasks() {
    return (
      <section className="panel-card card task-card">
        <div className="section-title compact-title"><div><span className="section-kicker">A LITTLE PROGRESS</span><h2>Today’s focus</h2></div><span className="task-count">{completedTasks}/{tasks.length}</span></div>
        <div className="task-list">
          {tasks.map((task) => <label className={`task-row ${task.done ? 'task-complete' : ''}`} key={task.id}>
            <input type="checkbox" checked={task.done} onChange={() => void toggleTask(task)} />
            <span className="custom-check"><Check size={11} /></span><span>{task.title}</span>
          </label>)}
        </div>
        <form className="task-add" onSubmit={addTask}><Plus size={15} /><input value={taskDraft} onChange={(event) => setTaskDraft(event.target.value)} placeholder="Add a small next step..." aria-label="New task" maxLength={200} /><button type="submit" disabled={!taskDraft.trim()} aria-label="Add task"><ArrowUpRight size={15} /></button></form>
      </section>
    )
  }

  function renderHome() {
    return (
      <>
        <section className="hero-card">
          <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-glow" />
          <img className="hero-logo" src="/project404-logo.png" alt="PROJECT 404" />
          <div className="hero-content">
            <span className="hero-kicker"><span className="status-pulse" /> THE WORLD OF BUILDERS</span>
            <h2>Big ideas need<br /><em>good people.</em></h2>
            <p>Find your people. Start something. Make it real.</p>
            <div className="hero-actions"><button className="button button-primary" onClick={() => openCreate('project')}><Plus size={16} /> Start a project</button><button className="button button-ghost" onClick={() => changeView('Discover')}>Meet the community <ArrowUpRight size={15} /></button></div>
          </div>
          <div className="hero-signal"><span>404</span><i /><i /><i /><small>BUILDING<br />WHAT'S NEXT</small></div>
          <div className="hero-foot"><span>01 — IDEAS INTO MOTION</span><span>MADE FOR THE MAKERS <ArrowUpRight size={12} /></span></div>
        </section>

        <div className="sample-data-note">COMMUNITY PULSE <i /> {session && supabaseClient ? 'LIVE ACCOUNT DATA' : 'SAMPLE PREVIEW DATA'}</div>
        <div className="stats-row">
          <div className="stat-card card"><span className="stat-icon stat-orange"><Users size={16} /></span><div><strong>{session && supabaseClient ? groups.length : '12.8k'}</strong><small>{session && supabaseClient ? 'communities loaded' : 'builders finding their people'}</small></div><span className="stat-trend">{session && supabaseClient ? 'SYNCED' : '+18%'} <ArrowUpRight size={12} /></span></div>
          <div className="stat-card card"><span className="stat-icon stat-violet"><FolderKanban size={16} /></span><div><strong>{session && supabaseClient ? projects.length : projects.length + 240}</strong><small>ideas moving forward</small></div><span className="stat-trend">{session && supabaseClient ? 'SYNCED' : '+12%'} <ArrowUpRight size={12} /></span></div>
          <div className="stat-card card"><span className="stat-icon stat-blue"><Zap size={16} /></span><div><strong>{session && supabaseClient ? posts.length : 86}</strong><small>{session && supabaseClient ? 'updates loaded' : 'teams building right now'}</small></div><span className="stat-trend">{session && supabaseClient ? 'SYNCED' : 'SAMPLE'} <span className="status-pulse" /></span></div>
        </div>

        <div className="section-title"><div><span className="section-kicker">MADE WITH INTENTION</span><h2>Projects in motion</h2></div><button className="text-link" onClick={() => changeView('Projects')}>Explore projects <ArrowUpRight size={14} /></button></div>
        {renderProjectCards(true)}

        <div className="home-lower">
          <section className="home-feed"><div className="section-title"><div><span className="section-kicker">FROM YOUR CORNER OF 404</span><h2>Community notes</h2></div><button className="text-link" onClick={() => changeView('Feed')}>Open feed <ArrowUpRight size={14} /></button></div>{renderPosts(2)}</section>
          <aside className="home-side">
            {renderTasks()}
            <section className="build-note card"><div className="note-icon"><Sparkles size={17} /></div><div><span className="section-kicker">BUILD IN PUBLIC</span><h3>Your progress is a story.</h3><p>Share a small update. Help someone else start.</p></div><button aria-label="Write a build update" onClick={() => { changeView('Feed'); window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 0) }}><ArrowUpRight size={16} /></button></section>
          </aside>
        </div>
      </>
    )
  }

  function renderDiscover() {
    return <><div className="section-title"><div><span className="section-kicker">{session && supabaseClient ? 'PROJECTS YOU CAN ACCESS' : 'PROJECT DISCOVERY · SAMPLE DATA'}</span><h2>Open doors</h2></div><button className="text-link" onClick={() => changeView('Team Up')}>Find a team <ArrowUpRight size={14} /></button></div>{renderProjectCards()}<div className="section-title section-after"><div><span className="section-kicker">{session && supabaseClient ? 'COMMUNITIES YOU CAN ACCESS' : 'COMMUNITY DIRECTORY · SAMPLE DATA'}</span><h2>Find your corner</h2></div><button className="text-link" onClick={() => changeView('Groups')}>All communities <ArrowUpRight size={14} /></button></div>{renderGroups()}</>
  }

  function renderFeed() {
    return <>{renderComposer()}<div className="feed-filter"><span><span className="status-pulse" /> Community updates · {session && supabaseClient ? 'Supabase' : 'Sample data'}</span><button onClick={() => setSearch('')}>For you <ChevronDown size={14} /></button></div>{renderPosts()}</>
  }

  function renderGroupsPage() {
    return <><div className="feature-banner group-banner"><div className="banner-symbol"><Users size={21} /></div><div><span className="section-kicker">A PLACE TO BELONG</span><h2>Build your corner of the internet.</h2><p>Start a community for the people you want to build with.</p></div><button className="button button-primary" onClick={() => openCreate('group')}><Plus size={15} /> Create a group</button></div><div className="section-title"><div><span className="section-kicker">{session && supabaseClient ? 'COMMUNITIES FROM SUPABASE' : 'COMMUNITIES FOR EVERY CURIOSITY · SAMPLE DIRECTORY'}</span><h2>Find your people</h2></div><span className="result-count">{groups.length} communities</span></div>{renderGroups()}</>
  }

  function renderMessages() {
    return (
      <section className="messages-shell card">
        <div className="conversation-list">
          <div className="conversation-head">
            <span className="section-kicker">{cloudMessagesEnabled ? 'YOUR PEOPLE' : 'SAMPLE CONVERSATIONS'}</span>
            <button
              className="icon-quiet"
              onClick={() => {
                setMessageSearchOpen((open) => !open)
                setContactSearch('')
                setContactResults([])
                setContactSearchLoading(false)
              }}
              aria-label={messageSearchOpen ? 'Close new conversation' : 'New conversation'}
              title={messageSearchOpen ? 'Close' : 'New conversation'}
            >{messageSearchOpen ? <X size={17} /> : <Plus size={17} />}</button>
          </div>
          {cloudMessagesEnabled && messageSearchOpen && (
            <div className="message-contact-search">
              <input
                autoFocus
                value={contactSearch}
                onChange={(event) => {
                  const value = event.target.value
                  setContactSearch(value)
                  setContactResults([])
                  setContactSearchLoading(false)
                }}
                placeholder="Search members..."
                aria-label="Search members to message"
              />
              {contactSearch.trim().length < 2 && <small>Enter at least 2 characters.</small>}
              {contactSearchLoading && <small>Searching members...</small>}
              {!contactSearchLoading && contactSearch.trim().length >= 2 && contactResults.length === 0 && (
                <small>No members found.</small>
              )}
              {contactResults.map((contact) => (
                <button
                  className="message-contact-result"
                  key={contact.id}
                  onClick={() => {
                    setMessageContacts((current) => mergeMessageContacts(current, [contact]))
                    setSelectedChat(contact.id)
                    setMessageSearchOpen(false)
                    setContactSearch('')
                  }}
                >
                  <span className="avatar avatar-contact">{contact.avatar}</span>
                  <span><strong>{contact.name}</strong><small>{contact.handle}</small></span>
                </button>
              ))}
            </div>
          )}
          {cloudMessagesEnabled ? messageContacts.map((contact) => {
            const latestMessage = messages.filter((message) => message.chat === contact.id).at(-1)
            return (
              <button
                className={`conversation-item ${selectedChat === contact.id ? 'conversation-active' : ''}`}
                key={contact.id}
                onClick={() => setSelectedChat(contact.id)}
              >
                <span className="avatar avatar-contact">{contact.avatar}</span>
                <span className="conversation-copy">
                  <strong>{contact.name}</strong>
                  <small>{latestMessage?.text ?? 'Start a conversation'}</small>
                </span>
                {latestMessage && <span className="conversation-time">{latestMessage.time}</span>}
              </button>
            )
          }) : (
            <>
              <button className={`conversation-item ${selectedChat === 'maya' ? 'conversation-active' : ''}`} onClick={() => setSelectedChat('maya')}><span className="avatar avatar-ml">ML</span><span className="conversation-copy"><strong>Maya Levi</strong><small>That sounds exciting ✨</small></span><span className="conversation-time">10:31</span></button>
              <button className={`conversation-item ${selectedChat === 'daniel' ? 'conversation-active' : ''}`} onClick={() => setSelectedChat('daniel')}><span className="avatar avatar-dc">DC</span><span className="conversation-copy"><strong>Daniel Cohen</strong><small>Sent you a project invite</small></span><span className="unread-dot" /></button>
            </>
          )}
          {cloudMessagesEnabled && messagesLoading && <div className="conversation-note"><LoaderCircle size={14} className="spin" /> Loading conversations...</div>}
          {cloudMessagesEnabled && messageError && <div className="message-error" role="alert">{messageError}</div>}
          <div className="conversation-note"><Sparkles size={14} /><span>{cloudMessagesEnabled ? 'Private direct messages · synced live' : 'Preview messages stay on this device.'}</span></div>
        </div>
        <div className="chat-pane">
          <div className="chat-heading">
            <span className={`avatar ${cloudMessagesEnabled ? 'avatar-contact' : selectedChat === 'maya' ? 'avatar-ml' : 'avatar-dc'}`}>
              {cloudMessagesEnabled ? activeMessageContact?.avatar ?? '••' : selectedChat === 'maya' ? 'ML' : 'DC'}
            </span>
            <div>
              <strong>{cloudMessagesEnabled ? activeMessageContact?.name ?? 'Your messages' : selectedChat === 'maya' ? 'Maya Levi' : 'Daniel Cohen'}</strong>
              <small>{cloudMessagesEnabled ? activeMessageContact?.handle ?? 'Choose a member to message' : 'Sample conversation'}</small>
            </div>
            <button className="icon-quiet" onClick={() => flash('Conversation details are coming soon.')} aria-label="Conversation details"><MoreHorizontal size={18} /></button>
          </div>
          <div className="chat-messages">
            <div className="day-divider"><span>{cloudMessagesEnabled ? 'DIRECT MESSAGES' : 'TODAY'}</span></div>
            {visibleChatMessages.map((message) => {
              const isOwnMessage = cloudMessagesEnabled ? message.senderId === session?.user.id : message.author === 'Alex'
              return <div className={`message-bubble ${isOwnMessage ? 'message-own' : ''}`} key={message.id}><p>{message.text}</p><small>{message.time}</small></div>
            })}
            {messagesLoading && visibleChatMessages.length === 0 && <div className="message-empty"><LoaderCircle size={16} className="spin" /> Loading messages...</div>}
            {!messagesLoading && visibleChatMessages.length === 0 && (
              <div className="message-empty">
                {cloudMessagesEnabled && !selectedChat
                  ? 'Start a conversation with a community member.'
                  : search ? 'No messages match this search.' : 'You’re all caught up. Say hello and start building.'}
              </div>
            )}
          </div>
          <form className="message-compose" onSubmit={sendMessage}>
            <input
              value={messageDraft}
              onChange={(event) => setMessageDraft(event.target.value)}
              placeholder={cloudMessagesEnabled && !selectedChat ? 'Choose a member to start...' : 'Write something thoughtful...'}
              aria-label="Message"
              maxLength={4000}
              disabled={messagesLoading || (cloudMessagesEnabled && !selectedChat)}
            />
            <button className="send-button" type="submit" disabled={!messageDraft.trim() || messagesLoading || (cloudMessagesEnabled && !selectedChat)} aria-label="Send message"><Send size={16} /></button>
          </form>
        </div>
      </section>
    )
  }

  function renderTeamUp() {
    const opportunities = [
      { initials: 'MO', title: 'Help shape an open-source AI reviewer', team: 'Mosaic AI · 4 builders', skills: ['React', 'TypeScript', 'Open source'], role: 'FRONTEND BUILDER', color: 'violet' },
      { initials: 'ST', title: 'Make tiny games with a big heart', team: 'Soft Tide Studio · 3 builders', skills: ['Game design', 'Unity', 'Illustration'], role: 'GAME DESIGNER', color: 'blue' },
      { initials: 'OR', title: 'Reimagine how remote teams connect', team: 'Orbit · 6 builders', skills: ['Product', 'Figma', 'Research'], role: 'PRODUCT PARTNER', color: 'orange' },
    ]
    return <><div className="feature-banner team-banner"><div className="banner-symbol"><Zap size={21} /></div><div><span className="section-kicker">GOOD WORK IS A TEAM SPORT</span><h2>Find the missing piece.</h2><p>Real projects, kind people, room to make a difference.</p></div><button className="button button-primary" onClick={() => openCreate('project')}><Plus size={15} /> Start a project</button></div><div className="section-title"><div><span className="section-kicker">OPEN TO GOOD PEOPLE</span><h2>Teams looking for you</h2></div><span className="result-count">Sample opportunities</span></div><div className="opportunity-list">{opportunities.map((item) => { const applied = appliedOpportunities.includes(item.initials); return <article className="opportunity-card card" key={item.initials}><span className={`community-mark mark-${item.color}`}>{item.initials}</span><div className="opportunity-main"><span className="section-kicker">{item.role}</span><h3>{item.title}</h3><p>{item.team}</p><div className="project-tags">{item.skills.map((skill) => <span key={skill}>{skill}</span>)}</div></div><button className={`button ${applied ? 'button-joined' : 'button-secondary'}`} disabled={applied} onClick={() => { setAppliedOpportunities((current) => [...current, item.initials]); flash('Your interest has been saved locally.') }}>{applied ? <><Check size={14} /> Interest saved</> : <>I’m interested <ArrowUpRight size={14} /></>}</button></article> })}</div></>
  }

  function renderProjects() {
    return <><div className="feature-banner project-banner"><div className="banner-symbol"><Rocket size={21} /></div><div><span className="section-kicker">FROM SPARK TO SOMETHING REAL</span><h2>Every great thing starts somewhere.</h2><p>Give your idea a home. Invite your people when you’re ready.</p></div><button className="button button-primary" onClick={() => openCreate('project')}><Plus size={15} /> New project</button></div><div className="section-title"><div><span className="section-kicker">{session && supabaseClient ? 'YOUR CREATIVE UNIVERSE · SUPABASE' : 'YOUR CREATIVE UNIVERSE · LOCAL PREVIEW'}</span><h2>Projects in motion</h2></div><span className="result-count">{projects.length} projects</span></div>{renderProjectCards()}</>
  }

  function renderWorkspace() {
    const hasServerProject = Boolean(activeProject && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(activeProject.id))
    if (session && supabaseClient) {
      if (cloudLoading) return <div className="editor-loading card"><span className="status-pulse" /> Loading your projects…</div>
      if (!hasServerProject) {
        return <section className="workspace-empty card"><span className="section-kicker">A PROJECT NEEDS A HOME</span><h2>Create a project to open its shared files.</h2><p>Personal preview projects are kept local and are not uploaded to your account.</p><button className="button button-primary" onClick={() => openCreate('project')}><Plus size={15} /> Create a project</button></section>
      }
      if (!activeProject.editable) {
        return <section className="workspace-empty card"><span className="section-kicker">PROJECT ACCESS</span><h2>{activeProject.joinable ? `Join ${activeProject.name} to edit its files.` : `You do not have edit access to ${activeProject.name}.`}</h2><p>Workspace files are only available to project members.</p>{activeProject.joinable && <button className="button button-primary" disabled={joiningProjectId === activeProject.id} onClick={() => void joinProject(activeProject)}><Users size={15} /> {joiningProjectId === activeProject.id ? 'Joining…' : 'Join project'}</button>}</section>
      }
    }
    return <Suspense fallback={<div className="editor-loading card"><span className="status-pulse" /> Loading language workspace…</div>}><CodeWorkspace key={`${session?.user.id ?? 'local'}:${activeProject?.id ?? 'personal'}`} userId={session?.user.id} cloudSync={Boolean(session && supabaseClient && hasServerProject)} projectId={activeProject?.id ?? 'personal'} projectName={activeProject?.name ?? 'Personal workspace'} onNotify={flash} /></Suspense>
  }

  async function joinProject(project: Project) {
    if (!session) return
    setJoiningProjectId(project.id)
    try {
      await joinServerProject(session.user.id, project.id)
      setProjects((current) => current.map((item) => item.id === project.id
        ? { ...item, editable: true, joinable: false, members: item.members + 1 }
        : item))
      flash(`You joined ${project.name}.`)
    } catch (error) {
      console.error(`Could not join project ${project.id}.`, error)
      flash(`Could not join the project: ${getErrorMessage(error)}`)
    } finally {
      setJoiningProjectId('')
    }
  }

  function renderAiStudio() {
    const agents = [
      { icon: Sparkles, name: 'The Architect', role: 'Plans the shape of your idea', color: 'orange' },
      { icon: Bot, name: 'The Builder', role: 'Turns a plan into thoughtful code', color: 'violet' },
      { icon: Check, name: 'The Reviewer', role: 'Helps you ship with confidence', color: 'blue' },
    ]
    return <><div className="ai-hero card"><div className="ai-orb"><span /><i /><i /><i /></div><div className="ai-hero-copy"><span className="section-kicker">YOUR AI, YOUR RULES</span><h2>More than a prompt.<br /><em>A team you can direct.</em></h2><p>Bring your own AI provider when you’re ready. Your keys stay yours, and every action stays in your hands.</p><button className="button button-primary" onClick={() => flash('AI providers are not connected in this local preview.')}>Explore provider setup <ArrowUpRight size={15} /></button></div><span className="ai-preview-label"><i /> PROVIDER NOT CONNECTED</span></div><div className="section-title"><div><span className="section-kicker">MEET THE CREW</span><h2>Specialists, on your terms</h2></div><span className="result-count">Designed for human direction</span></div><div className="agent-grid">{agents.map(({ icon: Icon, name, role, color }) => <article className="agent-card card" key={name}><span className={`agent-icon agent-${color}`}><Icon size={18} /></span><span className="agent-status">NOT CONNECTED</span><h3>{name}</h3><p>{role}</p><div className="agent-permission"><Check size={13} /> You approve every action</div></article>)}</div><div className="integrity-note"><Sparkles size={16} /><span><strong>Honest by design.</strong> These agent cards are a product preview. No AI model is running and no provider credentials are stored in this prototype.</span></div></>
  }

  function renderActivePage() {
    switch (activeView) {
      case 'Home': return renderHome()
      case 'Discover': return renderDiscover()
      case 'Feed': return renderFeed()
      case 'Groups': return renderGroupsPage()
      case 'Messages': return renderMessages()
      case 'Team Up': return renderTeamUp()
      case 'Projects': return renderProjects()
      case 'Workspace': return renderWorkspace()
      case 'AI Studio': return renderAiStudio()
    }
  }

  const copy = pageCopy[activeView]

  if (supabaseConfigError) return <AuthScreen error={supabaseConfigError} isConfigurationError />
  if (authLoading) {
    return <main className="auth-screen"><div className="auth-loading" role="status"><span className="auth-spinner"><LoaderCircle size={20} /></span>Connecting to your account…</div></main>
  }
  if (supabaseClient && (!session || passwordRecovery)) {
    return <AuthScreen key={passwordRecovery ? 'password-recovery' : 'account'} error={authError} recoveryMode={passwordRecovery} />
  }

  return (
    <div className="app-shell">
      {notice && <div className="toast" role="status"><span className="toast-mark"><Check size={13} /></span>{notice}</div>}
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <button className="brand" onClick={() => changeView('Home')} aria-label="PROJECT 404 home"><img src="/project404-logo.png" alt="" /><span><strong>PROJECT <i>404</i></strong><small>THE WORLD OF BUILDERS</small></span></button>
        <div className="sidebar-label">YOUR WORLD</div>
        <nav className="main-nav" aria-label="Primary navigation">
          {navigation.map(({ label, icon: Icon }) => <button key={label} className={`nav-item ${activeView === label ? 'active' : ''}`} onClick={() => changeView(label)}><Icon size={17} strokeWidth={1.8} /><span>{label}</span>{label === 'Messages' && <i className="nav-unread" />}</button>)}
        </nav>
        <div className="sidebar-note"><div className="sidebar-note-icon"><Sparkles size={14} /></div><p><strong>Built by people like you.</strong><span>Your next chapter starts here.</span></p><ArrowUpRight size={14} /></div>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setIsRtl((value) => !value)}><span className="language-mark">עב</span><span>{isRtl ? 'English layout' : 'עברית / RTL'}</span></button>
          <button className="nav-item" onClick={() => flash('Settings are part of the next platform milestone.')}><Settings size={17} /><span>Settings</span></button>
          <button className="profile-card" onClick={() => void signOut()} title={session ? 'Sign out' : 'Local preview profile'} aria-label={session ? `Sign out ${currentUserName}` : 'Local preview profile'}><span className="avatar avatar-alex">{currentUserInitials}</span><span className="profile-copy"><strong>{currentUserName}</strong><small>{session ? currentUserHandle : '@alexmorgan'} <i /></small></span><MoreHorizontal size={17} /></button>
        </div>
      </aside>

      <main className="main-column">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="Toggle navigation" onClick={() => setMenuOpen((open) => !open)}><Menu size={18} /></button>
          <div className="breadcrumb"><span>PROJECT 404</span><ChevronRight size={13} /><strong>{activeView.toUpperCase()}</strong></div>
          <div className="topbar-actions">
            <label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search this page..." aria-label="Search the current page" /><button type="button" onClick={() => { setCommandQuery(''); setCommandOpen(true) }} aria-label="Open command menu">⌘ K</button></label>
            <div className="notification-wrap"><button className="icon-button notification-button" aria-label="Notifications" onClick={() => setNotificationsOpen((open) => !open)}><Bell size={17} /><i /></button>{notificationsOpen && <div className="notification-popover"><div><strong>You’re all caught up.</strong><button className="icon-quiet" onClick={() => setNotificationsOpen(false)}><X size={15} /></button></div><p>Your people and projects will show up here.</p></div>}</div>
            <div className="create-wrap"><button className="button button-primary create-button" onClick={() => setCreateMenuOpen((open) => !open)}><Plus size={16} /><span>Create</span><ChevronDown size={13} /></button>{createMenuOpen && <div className="create-menu"><button onClick={() => { setCreateMenuOpen(false); changeView('Feed'); window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 0) }}><MessageCircle size={15} /> Write an update</button><button onClick={() => openCreate('project')}><FolderKanban size={15} /> Start a project</button><button onClick={() => openCreate('group')}><Users size={15} /> Create a community</button></div>}</div>
          </div>
        </header>

        <div className="page-wrap">
          <div className="page-heading"><div><span className="page-eyebrow">{copy.eyebrow}</span><h1>{copy.title}</h1><p>{copy.description}</p></div>          {activeView === 'Home' && <span className="welcome-chip"><CircleDot size={11} /> {session ? 'ACCOUNT CONNECTED' : 'LOCAL PREVIEW · SAMPLE DATA'}</span>}</div>
          {session && <div className={`backend-status ${cloudError ? 'backend-status-error' : ''}`} role={cloudError ? 'alert' : 'status'}>
            <CircleDot size={13} />
            <span><strong>Signed in as {session.user.email}.</strong> {cloudError ? `Could not sync account data: ${cloudError}` : cloudLoading ? 'Loading posts, projects, groups, and tasks from Supabase…' : 'Posts, likes, saves, projects, groups, and tasks sync with Supabase. Workspace files sync only inside a selected shared project; messages remain local to this device.'}</span>
            <button type="button" disabled={cloudLoading} onClick={() => { setCloudError(''); setCloudLoading(true); setCloudRetry((retry) => retry + 1) }}><RefreshCw size={12} /> {cloudLoading ? 'Syncing' : cloudError ? 'Retry' : 'Refresh'}</button>
          </div>}
          {renderActivePage()}
          <footer className="app-footer"><span>PROJECT 404 <i>·</i> THE WORLD OF BUILDERS</span><span>MADE FOR PEOPLE WHO MAKE THINGS <span>✳</span></span></footer>
        </div>
      </main>

      {commandOpen && <div className="overlay command-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCommandOpen(false) }}><div className="command-dialog"><div className="command-search"><Search size={18} /><input autoFocus value={commandQuery} placeholder="Where do you want to go?" onChange={(event) => setCommandQuery(event.target.value)} /><kbd>ESC</kbd><button className="icon-quiet" onClick={() => setCommandOpen(false)} aria-label="Close command palette"><X size={16} /></button></div><span className="section-kicker command-label">JUMP INTO YOUR WORLD</span>{commandMatches.map(({ label, icon: Icon }) => <button className="command-item" key={label} onClick={() => changeView(label)}><Icon size={16} /><span>{label}</span><kbd>↵</kbd></button>)}{commandMatches.length === 0 && <div className="empty-state command-empty"><strong>No destinations found</strong><span>Try another search.</span></div>}<div className="command-foot"><span>Select a destination</span><span>PROJECT 404 COMMAND</span></div></div></div>}

      {createDialog && <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateDialog(null) }}><form className="create-dialog card" onSubmit={createItem}><button className="dialog-close icon-quiet" type="button" onClick={() => setCreateDialog(null)} aria-label="Close"><X size={18} /></button><div className="dialog-emblem">{createDialog === 'project' ? <Rocket size={19} /> : <Users size={19} />}</div><span className="section-kicker">{createDialog === 'project' ? 'A NEW IDEA IN MOTION' : 'MAKE A PLACE FOR YOUR PEOPLE'}</span><h2>{createDialog === 'project' ? 'Start something good.' : 'Bring your people together.'}</h2><p>{createDialog === 'project' ? 'Give your project a name. The rest can come as you build.' : 'Create a community for the people you want to build with.'}</p><label className="field-label">{createDialog === 'project' ? 'PROJECT NAME' : 'COMMUNITY NAME'}<input autoFocus value={createName} onChange={(event) => setCreateName(event.target.value)} placeholder={createDialog === 'project' ? 'e.g. The next big thing' : 'e.g. Creative builders'} maxLength={70} required /></label><label className="field-label">A LITTLE ABOUT IT <textarea value={createDescription} onChange={(event) => setCreateDescription(event.target.value)} placeholder="What are you hoping to make together?" rows={3} maxLength={240} /></label><div className="dialog-actions"><button className="button button-ghost" type="button" onClick={() => setCreateDialog(null)}>Maybe later</button><button className="button button-primary" type="submit"><Plus size={15} /> {createDialog === 'project' ? 'Create project' : 'Create community'}</button></div><small className="local-note"><CircleDot size={12} /> Saved on this device only · Local preview</small></form></div>}
    </div>
  )
}

export default App
