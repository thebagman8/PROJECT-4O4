import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Editor, { useMonaco, type OnMount } from '@monaco-editor/react'
import {
  Braces, Check, ChevronDown, CircleDot, Copy, Download, FileCode2,
  FilePlus2, FolderOpen, Play, RotateCcw, Save, Trash2, Users,
} from 'lucide-react'
import {
  loadProjectFiles, removeProjectFile, saveProjectFile, subscribeToProjectFiles,
  type ServerProjectFile,
} from './lib/platformData'
import './monacoSetup'

type WorkspaceFile = {
  path: string
  language: string
  content: string
}

type CodeWorkspaceProps = {
  userId?: string
  cloudSync?: boolean
  projectId: string
  projectName: string
  onNotify: (message: string) => void
}

const starterFiles: WorkspaceFile[] = [
  {
    path: 'src/main.ts',
    language: 'typescript',
    content: `type Builder = {
  name: string
  idea: string
}

const builder: Builder = {
  name: 'Alex',
  idea: 'Make something meaningful',
}

console.info(\`Welcome, \${builder.name} — let's build: \${builder.idea}\`)
`,
  },
  {
    path: 'scripts/hello.py',
    language: 'python',
    content: `def welcome(builder: str) -> str:
    return f"Welcome to PROJECT 404, {builder}!"


if __name__ == "__main__":
    print(welcome("Alex"))
`,
  },
  {
    path: 'src/lib.rs',
    language: 'rust',
    content: `pub fn welcome(builder: &str) -> String {
    format!("Welcome to PROJECT 404, {builder}!")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn greets_the_builder() {
        assert_eq!(welcome("Alex"), "Welcome to PROJECT 404, Alex!");
    }
}
`,
  },
  {
    path: 'README.md',
    language: 'markdown',
    content: `# \${projectName}

An idea taking shape in PROJECT 404.

## Getting started

Add your files, choose a language, and keep building.
`,
  },
]

const languageByExtension: Record<string, string> = {
  bash: 'shell',
  c: 'c',
  cjs: 'javascript',
  cpp: 'cpp',
  cs: 'csharp',
  css: 'css',
  dart: 'dart',
  dockerfile: 'dockerfile',
  ex: 'elixir',
  exs: 'elixir',
  fs: 'fsharp',
  go: 'go',
  h: 'c',
  hpp: 'cpp',
  htm: 'html',
  html: 'html',
  java: 'java',
  js: 'javascript',
  json: 'json',
  jsx: 'javascript',
  kt: 'kotlin',
  kts: 'kotlin',
  lua: 'lua',
  md: 'markdown',
  mjs: 'javascript',
  php: 'php',
  ps1: 'powershell',
  py: 'python',
  r: 'r',
  rb: 'ruby',
  rs: 'rust',
  scss: 'scss',
  sh: 'shell',
  sql: 'sql',
  swift: 'swift',
  toml: 'ini',
  ts: 'typescript',
  tsx: 'typescript',
  txt: 'plaintext',
  vue: 'html',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
}

function isWorkspaceFile(value: unknown): value is WorkspaceFile {
  return typeof value === 'object'
    && value !== null
    && 'path' in value && typeof value.path === 'string'
    && 'language' in value && typeof value.language === 'string'
    && 'content' in value && typeof value.content === 'string'
}

function readWorkspaceFiles(storageKey: string, projectName: string): WorkspaceFile[] {
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored) {
      const parsed: unknown = JSON.parse(stored)
      if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(isWorkspaceFile)) return parsed
      console.warn(`Ignoring invalid workspace files in ${storageKey}.`)
    }
  } catch (error) {
    console.warn(`Could not read workspace files from ${storageKey}.`, error)
  }
  return getStarterFiles(projectName)
}

function getStarterFiles(projectName: string): WorkspaceFile[] {
  return starterFiles.map((file) => ({
    ...file,
    content: file.content.replace('${projectName}', projectName),
  }))
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unexpected server error.'
}

function languageFromPath(path: string): string {
  const filename = path.split('/').pop() ?? ''
  const extension = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() : ''
  if (filename.toLowerCase() === 'dockerfile') return 'dockerfile'
  return (extension && languageByExtension[extension]) || 'plaintext'
}

function normalizePath(path: string): string | null {
  const normalized = path.trim().replaceAll('\\', '/')
  if (!normalized || normalized.startsWith('/')) return null
  const segments = normalized.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..'
    || [...segment].some((character) => character.charCodeAt(0) < 32 || '<>:"|?*'.includes(character)))) return null
  return segments.join('/')
}

function fileName(path: string): string {
  return path.split('/').pop() ?? path
}

export default function CodeWorkspace({ userId, cloudSync = false, projectId, projectName, onNotify }: CodeWorkspaceProps) {
  const storageKey = userId ? `p404-user-${userId}-workspace:${projectId}` : `p404-workspace:${projectId}`
  const [files, setFiles] = useState<WorkspaceFile[]>(() => cloudSync ? [] : readWorkspaceFiles(storageKey, projectName))
  const filesRef = useRef(files)
  const [activePath, setActivePath] = useState(() => files[0]?.path ?? '')
  const [isAddingFile, setIsAddingFile] = useState(false)
  const [newFilePath, setNewFilePath] = useState('')
  const [fileError, setFileError] = useState('')
  const [isLoaded, setIsLoaded] = useState(!cloudSync)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [cloudError, setCloudError] = useState('')
  const [saveState, setSaveState] = useState(cloudSync ? 'Loading shared workspace' : 'Saved on this device')
  const dirtyPathsRef = useRef(new Set<string>())
  const remotePathsRef = useRef(new Set<string>())
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve())
  const monaco = useMonaco()
  const activeFile = files.find((file) => file.path === activePath) ?? files[0]
  const languageOptions = useMemo(() => (monaco?.languages.getLanguages() ?? [])
    .map(({ id, aliases }) => ({ id, label: aliases?.[0] ?? id }))
    .sort((left, right) => left.label.localeCompare(right.label)), [monaco])

  useEffect(() => {
    filesRef.current = files
  }, [files])

  useEffect(() => {
    if (!monaco) return
    monaco.editor.defineTheme('project404-graphite', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '777A83', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'E3A171' },
        { token: 'string', foreground: 'B8C99A' },
        { token: 'number', foreground: 'B5A0E4' },
      ],
      colors: {
        'editor.background': '#111215',
        'editor.foreground': '#E4E2DD',
        'editorLineNumber.foreground': '#595B63',
        'editorLineNumber.activeForeground': '#C0B9B0',
        'editor.selectionBackground': '#513A2A',
        'editor.lineHighlightBackground': '#17181C',
        'editorCursor.foreground': '#FFAF73',
        'editorIndentGuide.background1': '#28292E',
        'editorIndentGuide.activeBackground1': '#45464D',
      },
    })
  }, [monaco])

  useEffect(() => {
    if (!cloudSync) return
    let active = true
    void loadProjectFiles(projectId).then((remoteFiles) => {
      if (!active) return
      remotePathsRef.current = new Set(remoteFiles.map((file) => file.path))
      const loadedFiles = remoteFiles.length
        ? remoteFiles.map(({ path, language, content }) => ({ path, language, content }))
        : getStarterFiles(projectName)
      setFiles(loadedFiles)
      setActivePath(loadedFiles[0]?.path ?? '')
      setLoadFailed(false)
      setSaveState(remoteFiles.length ? 'Synced to shared workspace' : 'Starter files not yet synced')
      setCloudError('')
    }).catch((error: unknown) => {
      if (!active) return
      console.error(`Could not load workspace ${projectId} from Supabase.`, error)
      setFiles([])
      setActivePath('')
      setLoadFailed(true)
      setCloudError(getErrorMessage(error))
      setSaveState('Save failed')
    }).finally(() => {
      if (active) setIsLoaded(true)
    })
    return () => { active = false }
  }, [cloudSync, loadAttempt, projectId, projectName])

  const enqueueCloudSave = useCallback((snapshot: WorkspaceFile[], paths: string[]) => {
    paths.forEach((path) => dirtyPathsRef.current.delete(path))
    const operation = saveQueueRef.current.then(async () => {
      if (!userId) throw new Error('Sign in before saving files to a shared workspace.')
      const filesByPath = new Map(snapshot.map((file) => [file.path, file]))
      const changedFiles = paths.map((path) => filesByPath.get(path)).filter((file): file is WorkspaceFile => Boolean(file))
      await Promise.all(changedFiles.map((file) => saveProjectFile(userId ?? '', projectId, file)))
      changedFiles.forEach((file) => remotePathsRef.current.add(file.path))
      setCloudError('')
      setSaveState('Synced to shared workspace')
      return true
    }).catch((error: unknown) => {
      console.error(`Could not save workspace ${projectId} to Supabase.`, error)
      paths.forEach((path) => dirtyPathsRef.current.add(path))
      setCloudError(getErrorMessage(error))
      setSaveState('Save failed')
      return false
    })
    saveQueueRef.current = operation.then(() => undefined)
    return operation
  }, [projectId, userId])

  const saveNow = useCallback(() => {
    if (cloudSync) {
      if (!isLoaded || loadFailed) {
        onNotify('Load the shared workspace successfully before saving changes.')
        return
      }
      const snapshot = [...files]
      const paths = snapshot.map((file) => file.path)
      paths.forEach((path) => dirtyPathsRef.current.add(path))
      setSaveState('Saving…')
      void enqueueCloudSave(snapshot, paths).then((saved) => {
        if (saved) onNotify('Workspace synced to Supabase.')
        else onNotify('Could not sync workspace files. Check the workspace status and try again.')
      })
      return
    }

    try {
      localStorage.setItem(storageKey, JSON.stringify(files))
      setSaveState('Saved on this device')
      onNotify('Workspace saved on this device.')
    } catch (error) {
      console.error(`Could not save workspace ${projectId}.`, error)
      setSaveState('Save failed')
      onNotify('Could not save workspace files in this browser.')
    }
  }, [cloudSync, enqueueCloudSave, files, isLoaded, loadFailed, onNotify, projectId, storageKey])
  const saveNowRef = useRef(saveNow)

  useEffect(() => {
    saveNowRef.current = saveNow
  }, [saveNow])

  useEffect(() => {
    if (!isLoaded) return
    if (cloudSync) {
      const timeout = window.setTimeout(() => {
        const paths = [...dirtyPathsRef.current]
        if (!paths.length) return
        setSaveState('Saving…')
        void enqueueCloudSave(files, paths)
      }, 350)
      return () => window.clearTimeout(timeout)
    }

    const timeout = window.setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(files))
        setSaveState('Saved on this device')
      } catch (error) {
        console.error(`Could not save workspace ${projectId}.`, error)
        setSaveState('Save failed')
        onNotify('Could not save workspace files in this browser.')
      }
    }, 350)
    return () => window.clearTimeout(timeout)
  }, [cloudSync, enqueueCloudSave, files, isLoaded, onNotify, projectId, storageKey])

  useEffect(() => {
    if (!cloudSync || !isLoaded || loadFailed) return
    return subscribeToProjectFiles(projectId, (remoteFile: ServerProjectFile) => {
      if (dirtyPathsRef.current.has(remoteFile.path)) return
      const current = filesRef.current.find((file) => file.path === remoteFile.path)
      if (current?.content === remoteFile.content && current.language === remoteFile.language) return
      remotePathsRef.current.add(remoteFile.path)
      setFiles((currentFiles) => {
        const index = currentFiles.findIndex((file) => file.path === remoteFile.path)
        if (index < 0) return [...currentFiles, { path: remoteFile.path, language: remoteFile.language, content: remoteFile.content }]
        return currentFiles.map((file) => file.path === remoteFile.path
          ? { path: remoteFile.path, language: remoteFile.language, content: remoteFile.content }
          : file)
      })
    }, (path) => {
      if (dirtyPathsRef.current.has(path)) return
      remotePathsRef.current.delete(path)
      setFiles((currentFiles) => currentFiles.filter((file) => file.path !== path))
    }, (message) => {
      setCloudError(message)
    })
  }, [cloudSync, isLoaded, loadFailed, projectId])

  useEffect(() => {
    function handleSaveShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveNow()
      }
    }
    window.addEventListener('keydown', handleSaveShortcut)
    return () => window.removeEventListener('keydown', handleSaveShortcut)
  }, [saveNow])

  const handleEditorMount: OnMount = (editor, editorMonaco) => {
    editor.addCommand(editorMonaco.KeyMod.CtrlCmd | editorMonaco.KeyCode.KeyS, () => saveNowRef.current())
  }

  function updateActiveFile(update: Partial<WorkspaceFile>) {
    if (!activeFile) return
    if ((update.path === undefined || update.path === activeFile.path)
      && (update.language === undefined || update.language === activeFile.language)
      && (update.content === undefined || update.content === activeFile.content)) return
    if (cloudSync) dirtyPathsRef.current.add(activeFile.path)
    setSaveState('Saving…')
    setFiles((current) => current.map((file) => file.path === activeFile.path ? { ...file, ...update } : file))
  }

  function createFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (cloudSync && (!isLoaded || loadFailed)) {
      onNotify('Load the shared workspace successfully before adding files.')
      return
    }
    const path = normalizePath(newFilePath)
    if (!path) {
      setFileError('Use a relative path without empty, “.”, or “..” segments.')
      return
    }
    if (files.some((file) => file.path.toLowerCase() === path.toLowerCase())) {
      setFileError('A file with that name already exists.')
      return
    }
    const file = { path, language: languageFromPath(path), content: '' }
    if (cloudSync) dirtyPathsRef.current.add(path)
    setSaveState('Saving…')
    setFiles((current) => [...current, file])
    setActivePath(path)
    setNewFilePath('')
    setFileError('')
    setIsAddingFile(false)
    onNotify(cloudSync ? `${path} added to the shared workspace.` : `${path} added to this device’s workspace.`)
  }

  async function removeActiveFile() {
    if (!activeFile || files.length <= 1) return
    if (!window.confirm(`Delete ${activeFile.path} from ${cloudSync ? 'the shared workspace' : 'this device'}?`)) return
    if (cloudSync) {
      try {
        const path = activeFile.path
        dirtyPathsRef.current.delete(path)
        const deletion = saveQueueRef.current.then(() => removeProjectFile(projectId, path))
        saveQueueRef.current = deletion.catch((error: unknown) => {
          console.error(`Could not delete ${path} from Supabase.`, error)
          setCloudError(getErrorMessage(error))
          setSaveState('Save failed')
        }).then(() => undefined)
        await deletion
        remotePathsRef.current.delete(path)
        setCloudError('')
      } catch {
        onNotify('Could not delete the file from the shared workspace.')
        return
      }
    }
    const remaining = files.filter((file) => file.path !== activeFile.path)
    setSaveState('Saving…')
    setFiles(remaining)
    setActivePath(remaining[0]?.path ?? '')
  }

  async function copyActiveFile() {
    if (!activeFile) return
    try {
      await navigator.clipboard.writeText(activeFile.content)
      onNotify('File contents copied to clipboard.')
    } catch (error) {
      console.error('Could not copy workspace file contents.', error)
      onNotify('Clipboard access is unavailable in this window.')
    }
  }

  function downloadActiveFile() {
    if (!activeFile) return
    const url = URL.createObjectURL(new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = fileName(activeFile.path)
    link.style.display = 'none'
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    onNotify(`${fileName(activeFile.path)} downloaded.`)
  }

  function resetStarterFiles() {
    if (cloudSync && (!isLoaded || loadFailed)) {
      onNotify('Load the shared workspace successfully before resetting files.')
      return
    }
    if (!window.confirm(`Replace every file in ${cloudSync ? 'this shared workspace' : 'this local project'} with the original starter files?`)) return
    const restoredFiles = getStarterFiles(projectName)
    if (cloudSync) {
      const restoredPaths = new Set(restoredFiles.map((file) => file.path))
      const removedPaths = [...remotePathsRef.current].filter((path) => !restoredPaths.has(path))
      removedPaths.forEach((path) => dirtyPathsRef.current.delete(path))
      const deletion = saveQueueRef.current.then(async () => {
        await Promise.all(removedPaths.map((path) => removeProjectFile(projectId, path)))
        removedPaths.forEach((path) => remotePathsRef.current.delete(path))
      })
      saveQueueRef.current = deletion.catch((error: unknown) => {
        console.error(`Could not reset workspace ${projectId} in Supabase.`, error)
        setCloudError(getErrorMessage(error))
        setSaveState('Save failed')
      }).then(() => undefined)
      restoredFiles.forEach((file) => dirtyPathsRef.current.add(file.path))
    }
    setSaveState('Saving…')
    setFiles(restoredFiles)
    setActivePath(restoredFiles[0].path)
    onNotify('Starter files restored for this project.')
  }

  function retryWorkspaceLoad() {
    setIsLoaded(false)
    setLoadFailed(false)
    setCloudError('')
    setSaveState('Loading shared workspace')
    setLoadAttempt((attempt) => attempt + 1)
  }

  return (
    <div className="code-workspace card">
      <header className="code-toolbar">
        <div className="code-project"><span className="workspace-mini-icon"><Braces size={15} /></span><span><strong>{projectName}</strong><small>PROJECT WORKSPACE</small></span><ChevronDown size={14} /></div>
        <div className="code-toolbar-actions">
          <span className="workspace-privacy"><CircleDot size={11} /> {cloudSync ? 'SHARED FILES · SUPABASE' : 'PRIVATE · THIS DEVICE'}</span>
          <button className="code-action" disabled title="Project invitations and member presence are not implemented yet."><Users size={14} /> Invite</button>
          <button className="code-action" disabled title="Execution is unavailable until a sandboxed runtime is configured."><Play size={13} /> Run</button>
        </div>
      </header>

      <div className="code-workspace-body">
        <aside className="file-explorer">
          <div className="explorer-heading"><span>EXPLORER</span><button className="editor-icon-button" disabled={!isLoaded || loadFailed} onClick={() => { setIsAddingFile((open) => !open); setFileError('') }} aria-label="Add file"><FilePlus2 size={15} /></button></div>
          <div className="explorer-project"><FolderOpen size={14} /><span>{projectName.toUpperCase()}</span></div>
          {isAddingFile && <form className="new-file-form" onSubmit={createFile}><input autoFocus value={newFilePath} onChange={(event) => { setNewFilePath(event.target.value); setFileError('') }} placeholder="src/new-file.ts" aria-label="New relative file path" /><button type="submit" aria-label="Create file"><Check size={13} /></button></form>}
          {fileError && <p className="file-error" role="alert">{fileError}</p>}
          {cloudError && <p className="workspace-cloud-alert" role="alert">{cloudError}{loadFailed && <button className="workspace-cloud-retry" onClick={retryWorkspaceLoad}>Retry loading files</button>}</p>}
          <div className="file-list">{files.map((file) => (
            <button className={`file-item ${activeFile?.path === file.path ? 'file-active' : ''}`} key={file.path} onClick={() => setActivePath(file.path)} title={file.path}>
              <FileCode2 size={14} /><span><strong>{fileName(file.path)}</strong><small>{file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : 'root'}</small></span>
            </button>
          ))}</div>
          <div className="explorer-bottom"><span>{cloudSync ? 'SHARED PROJECT FILES' : 'LOCAL PROJECT FILES'}</span><span>{files.length} files</span></div>
        </aside>

        <section className="editor-column">
          <div className="editor-tabs">
            {files.map((file) => <button className={`editor-tab ${activeFile?.path === file.path ? 'editor-tab-active' : ''}`} key={file.path} onClick={() => setActivePath(file.path)} title={file.path}><FileCode2 size={13} /><span>{fileName(file.path)}</span>{activeFile?.path === file.path && <i />}</button>)}
            <button className="editor-tab-add" disabled={!isLoaded || loadFailed} onClick={() => setIsAddingFile(true)} aria-label="Add file"><FilePlus2 size={14} /></button>
          </div>

          {!isLoaded ? <div className="editor-empty" role="status">Loading project files…</div> : activeFile ? <div className="editor-frame">
            <Editor
              height="100%"
              path={activeFile.path}
              language={activeFile.language}
              value={activeFile.content}
              theme="project404-graphite"
              onChange={(value) => updateActiveFile({ content: value ?? '' })}
              onMount={handleEditorMount}
              options={{
                automaticLayout: true,
                minimap: { enabled: true, scale: 0.75 },
                fontSize: 12,
                fontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', monospace",
                fontLigatures: true,
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                renderLineHighlight: 'gutter',
                wordWrap: 'on',
                padding: { top: 14, bottom: 14 },
                tabSize: 2,
                bracketPairColorization: { enabled: true },
              }}
            />
          </div> : <div className="editor-empty">{cloudError ? 'Could not load the project files. Check the connection and retry.' : 'Create a file to begin.'}</div>}

          <div className="editor-statusbar">
            <span className="editor-status-language"><Braces size={12} /> Monaco · {languageOptions.length} language definitions</span>
            <span className={`editor-save-state ${saveState === 'Save failed' ? 'save-error' : ''}`}><Save size={12} /> {saveState}</span>
            {activeFile && <select aria-label="Select syntax language" value={activeFile.language} onChange={(event) => updateActiveFile({ language: event.target.value })}><option value="plaintext">Plain Text</option>{languageOptions.filter((language) => language.id !== 'plaintext').map((language) => <option value={language.id} key={language.id}>{language.label}</option>)}</select>}
          </div>
        </section>
      </div>

      <footer className="code-footer">
        <span><CircleDot size={12} /> {cloudSync ? 'SHARED PROJECT FILES · CLOUD SYNC' : 'PERSONAL WORKSPACE · NOT SHARED'}</span>
        <span className="code-footer-actions">
          <button onClick={saveNow} disabled={!isLoaded || loadFailed}><Save size={13} /> Save <kbd>⌘S</kbd></button>
          <button onClick={() => void copyActiveFile()} disabled={!activeFile}><Copy size={13} /> Copy</button>
          <button onClick={downloadActiveFile} disabled={!activeFile}><Download size={13} /> Download</button>
          <button className="delete-file-action" onClick={() => void removeActiveFile()} disabled={!activeFile || files.length <= 1 || !isLoaded || loadFailed} title={files.length <= 1 ? 'Keep at least one file in the project.' : `Delete this ${cloudSync ? 'shared project' : 'local'} file`}><Trash2 size={13} /> Delete</button>
          <button className="reset-files-action" onClick={resetStarterFiles} disabled={!isLoaded || loadFailed}><RotateCcw size={13} /> Reset starter files</button>
        </span>
      </footer>
    </div>
  )
}
