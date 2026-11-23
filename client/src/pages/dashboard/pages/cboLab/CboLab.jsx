import { useCallback, useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import {
  Activity, Archive, Bell, ClipboardList,
  Copy, FileText, FlaskConical, Link2, LoaderCircle, MessageCircle,
  Paperclip, Plus, Search, Send, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react'
import { api, getErrorMessage } from '../../../../lib/api'
import { getToken } from '../../../../lib/auth'
import { USER_ROLES } from '../../../../store/slices/uiSlice'

const cardRadius = { borderRadius: '1.6rem 0.45rem 1.6rem 0.45rem' }
const chipRadius = { borderRadius: '0.95rem 0.3rem 0.95rem 0.3rem' }
const surface = 'border border-gray-200/70 bg-white shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528]'
const field = 'form-field w-full rounded-lg px-3 py-2 text-[12px] text-gray-800 dark:text-gray-100'
const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-[12px] font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-400'
const softButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[12px] font-semibold text-gray-700 transition hover:bg-gray-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-gray-200 dark:hover:bg-white/[0.08]'
const tabs = [
  { id: 'messages', label: 'Messages', icon: MessageCircle },
  { id: 'tasks', label: 'Tasks', icon: ClipboardList },
  { id: 'announcements', label: 'Announcements', icon: MegaphoneIcon },
  { id: 'members', label: 'Members', icon: Users },
  { id: 'activity', label: 'Activity', icon: Activity },
]
const purposes = ['Project', 'Research', 'Revision', 'Discussion', 'General Collaboration']
const allowedReactions = ['👍', '❤️', '😂', '🎉', '🙏']
const formatDate = (value, options = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) =>
  value ? new Date(value).toLocaleString(undefined, options) : 'No date'
const formatSize = (bytes = 0) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`

function MegaphoneIcon(props) {
  return <Sparkles {...props} />
}

const CboLab = () => {
  const user = useSelector((state) => state.user.user)
  const role = user?.role
  const isTeacher = role === USER_ROLES.TEACHER
  const principalKey = user?._id || user?.id ? `user:${user._id || user.id}` : ''
  const [labs, setLabs] = useState([])
  const [labSearch, setLabSearch] = useState('')
  const [selectedLabId, setSelectedLabId] = useState('')
  const [workspace, setWorkspace] = useState(null)
  const [messages, setMessages] = useState([])
  const [messageCursor, setMessageCursor] = useState(null)
  const [hasOlderMessages, setHasOlderMessages] = useState(false)
  const [loadingLabs, setLoadingLabs] = useState(true)
  const [loadingWorkspace, setLoadingWorkspace] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [activeTab, setActiveTab] = useState('messages')
  const [joinCode, setJoinCode] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({ name: '', description: '', purpose: 'General Collaboration', deadline: '' })
  const [generatedCode, setGeneratedCode] = useState('')
  const [messageText, setMessageText] = useState('')
  const [pendingFiles, setPendingFiles] = useState([])
  const [replyTarget, setReplyTarget] = useState(null)
  const [taskForm, setTaskForm] = useState({ title: '', description: '', dueAt: '', memberId: '' })
  const [announcementForm, setAnnouncementForm] = useState({ title: '', body: '' })
  const fileInputRef = useRef(null)
  const [workspaceSearch, setWorkspaceSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [notice, setNotice] = useState('')
  const messageScrollRef = useRef(null)

  const loadLabs = useCallback(async () => {
    setLoadingLabs(true)
    try {
      const { data } = await api.get('/api/user/cbo-labs', { params: { search: labSearch.trim() } })
      setLabs(data.labs || [])
      setSelectedLabId((current) => current || data.labs?.[0]?.id || '')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoadingLabs(false)
    }
  }, [labSearch])

  const loadWorkspace = useCallback(async (labId) => {
    const { data } = await api.get(`/api/user/cbo-labs/${labId}`)
    setWorkspace(data)
    return data
  }, [])

  const loadMessages = useCallback(async (labId, before = '') => {
    const { data } = await api.get(`/api/user/cbo-labs/${labId}/messages`, {
      params: { limit: 40, ...(before ? { before } : {}) },
    })
    setMessages((current) => {
      if (!before) return data.messages || []
      const existing = new Set(current.map((message) => message.id))
      return [...(data.messages || []).filter((message) => !existing.has(message.id)), ...current]
    })
    setHasOlderMessages(Boolean(data.hasMore))
    setMessageCursor(data.nextCursor || null)
    return data
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(loadLabs, 180)
    return () => window.clearTimeout(timer)
  }, [loadLabs])

  useEffect(() => {
    if (!selectedLabId) {
      return undefined
    }
    let live = true
    Promise.all([
      api.get(`/api/user/cbo-labs/${selectedLabId}`),
      api.get(`/api/user/cbo-labs/${selectedLabId}/messages`, { params: { limit: 40 } }),
      api.post(`/api/user/cbo-labs/${selectedLabId}/read`),
    ]).then(([details, history]) => {
      if (!live) return
      setWorkspace(details.data)
      setMessages(history.data.messages || [])
      setHasOlderMessages(Boolean(history.data.hasMore))
      setMessageCursor(history.data.nextCursor || null)
      setLabs((current) => current.map((lab) => lab.id === selectedLabId ? { ...lab, unreadCount: 0 } : lab))
    }).catch((requestError) => {
      if (!live) return
      setWorkspace(null)
      setMessages([])
      setError(getErrorMessage(requestError))
    }).finally(() => {
      if (live) setLoadingWorkspace(false)
    })
    return () => { live = false }
  }, [selectedLabId])

  useEffect(() => {
    if (!selectedLabId || !workspace?.membership?.id) return undefined
    const controller = new AbortController()
    let cancelled = false
    const connect = async () => {
      try {
        const token = getToken()
        if (!token) return
        const response = await fetch(`${api.defaults.baseURL}/api/user/cbo-labs/${selectedLabId}/events`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        })
        if (!response.ok || !response.body) return
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (!cancelled) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const frames = buffer.split('\n\n')
          buffer = frames.pop() || ''
          for (const frame of frames) {
            const typeLine = frame.split('\n').find((line) => line.startsWith('event:')) || ''
            if (typeLine.trim() !== 'event: activity') continue
            const dataLine = frame.split('\n').find((line) => line.startsWith('data:'))
            if (!dataLine) continue
            const event = JSON.parse(dataLine.slice(5).trim())
            if (['message', 'message_updated', 'reaction'].includes(event.type) && event.message) {
              setMessages((current) => {
                const byId = new Map(current.map((item) => [item.id, item]))
                byId.set(event.message.id, event.message)
                return [...byId.values()].sort((left, right) => new Date(left.createdAt) - new Date(right.createdAt))
              })
            } else if (event.type === 'message_removed') {
              await loadMessages(selectedLabId)
            }
            if (!['message', 'message_updated', 'reaction'].includes(event.type)) {
              await loadWorkspace(selectedLabId).catch(() => {})
            }
            await loadLabs()
          }
        }
      } catch (streamError) {
        if (!cancelled && streamError.name !== 'AbortError') console.warn('CBO-Lab live connection ended.', streamError)
      }
    }
    connect()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [selectedLabId, workspace?.membership?.id, loadLabs, loadMessages, loadWorkspace])

  useEffect(() => {
    if (!selectedLabId || workspaceSearch.trim().length < 2) {
      return undefined
    }
    let live = true
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get(`/api/user/cbo-labs/${selectedLabId}/search`, { params: { q: workspaceSearch.trim() } })
        if (live) setSearchResults(data.results || [])
      } catch {
        if (live) setSearchResults([])
      }
    }, 220)
    return () => { live = false; window.clearTimeout(timer) }
  }, [selectedLabId, workspaceSearch])

  const runAction = async (action, successMessage = '') => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      if (successMessage) setNotice(successMessage)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setBusy(false)
    }
  }

  const submitCreateLab = async (event) => {
    event.preventDefault()
    await runAction(async () => {
      const { data } = await api.post('/api/user/cbo-labs', createForm)
      setGeneratedCode(data.inviteCode)
      setSelectedLabId(data.lab.id)
      setCreateOpen(false)
      setCreateForm({ name: '', description: '', purpose: 'General Collaboration', deadline: '' })
      await loadLabs()
    }, 'Lab created. Copy the joining code now; it is shown only when generated.')
  }

  const submitJoin = async (event) => {
    event.preventDefault()
    await runAction(async () => {
      const { data } = await api.post('/api/user/cbo-labs/join', { code: joinCode })
      setSelectedLabId(data.lab.id)
      setJoinCode('')
      await loadLabs()
    }, 'You are now a member of the Lab.')
  }

  const copyInviteCode = async (code = generatedCode) => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setNotice('Joining code copied to clipboard.')
    } catch {
      setNotice(`Copy this code: ${code}`)
    }
  }

  const copyCurrentInviteCode = async () => {
    await runAction(async () => {
      const { data } = await api.get(`/api/user/cbo-labs/${selectedLabId}/invite-code`)
      await copyInviteCode(data.inviteCode)
    })
  }

  const rotateCode = async () => {
    if (!window.confirm('Generate a new joining code? The current code will stop working immediately.')) return;
    await runAction(async () => {
      const { data } = await api.post(`/api/user/cbo-labs/${selectedLabId}/invite-code`)
      setGeneratedCode(data.inviteCode)
      await loadWorkspace(selectedLabId)
    }, 'A new joining code is ready. The previous code no longer works.')
  }

  const revokeCode = async () => {
    const confirmed = window.confirm('Are you sure you want to revoke this Lab’s joining code? Anyone trying to join with the current code will no longer be able to use it.');
    if (!confirmed) return;
    await runAction(async () => {
      await api.delete(`/api/user/cbo-labs/${selectedLabId}/invite-code`)
      setGeneratedCode('')
      await loadWorkspace(selectedLabId)
    }, 'The joining code has been revoked.')
  }

  const sendMessage = async (event) => {
    event.preventDefault()
    const content = messageText.trim()
    if (!content && !pendingFiles.length) return
    await runAction(async () => {
      const formData = new FormData()
      formData.append('content', content)
      if (replyTarget) formData.append('replyTo', replyTarget.id)
      pendingFiles.forEach((file) => formData.append('materials', file))
      const { data } = await api.post(`/api/user/cbo-labs/${selectedLabId}/messages`, formData)
      setMessages((current) => current.some((item) => item.id === data.message.id) ? current : [...current, data.message])
      setMessageText('')
      setPendingFiles([])
      if (fileInputRef.current) fileInputRef.current.value = ''
      setReplyTarget(null)
      await loadLabs()
    })
  }

  const selectAttachments = (event) => {
    const chosen = Array.from(event.target.files || [])
    const accepted = chosen.filter((file) => file.size > 0 && file.size <= 10 * 1024 * 1024)
    if (accepted.length !== chosen.length) setError('Each attachment must be non-empty and 10 MB or smaller.')
    if (pendingFiles.length + accepted.length > 5) setError('You can attach up to five files per message.')
    setPendingFiles((current) => [...current, ...accepted].slice(0, 5))
    event.target.value = ''
  }

  const loadOlderMessages = async () => {
    if (!messageCursor) return
    await runAction(() => loadMessages(selectedLabId, messageCursor))
  }

  const reactToMessage = async (messageId, emoji) => {
    try {
      const { data } = await api.post(`/api/user/cbo-labs/${selectedLabId}/messages/${messageId}/reactions`, { emoji })
      setMessages((current) => current.map((item) => item.id === messageId ? data.message : item))
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  const deleteMessage = async (messageId) => {
    await runAction(async () => {
      await api.delete(`/api/user/cbo-labs/${selectedLabId}/messages/${messageId}`)
      await loadMessages(selectedLabId)
    })
  }

  const createTask = async (event) => {
    event.preventDefault()
    await runAction(async () => {
      await api.post(`/api/user/cbo-labs/${selectedLabId}/tasks`, taskForm)
      setTaskForm({ title: '', description: '', dueAt: '', memberId: '' })
      await loadWorkspace(selectedLabId)
      await loadLabs()
    }, 'Task added to the Lab.')
  }

  const changeTaskStatus = async (taskId, status) => {
    await runAction(async () => {
      await api.patch(`/api/user/cbo-labs/${selectedLabId}/tasks/${taskId}`, { status })
      await loadWorkspace(selectedLabId)
    })
  }

  const createAnnouncement = async (event) => {
    event.preventDefault()
    await runAction(async () => {
      await api.post(`/api/user/cbo-labs/${selectedLabId}/announcements`, announcementForm)
      setAnnouncementForm({ title: '', body: '' })
      await loadWorkspace(selectedLabId)
      await loadLabs()
    }, 'Announcement published.')
  }

  const downloadFile = async (fileId, fileName) => {
    try {
      const { data } = await api.get(`/api/user/cbo-labs/${selectedLabId}/files/${fileId}/download`, { responseType: 'blob' })
      const objectUrl = URL.createObjectURL(data)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = fileName
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  const leaveLab = async () => {
    await runAction(async () => {
      await api.post(`/api/user/cbo-labs/${selectedLabId}/leave`)
      setSelectedLabId('')
      setWorkspace(null)
      await loadLabs()
    }, 'You left the Lab.')
  }

  const toggleArchive = async () => {
    const nextStatus = workspace?.lab?.status === 'archived' ? 'active' : 'archived'
    if (nextStatus === 'archived' && !window.confirm('Are you sure you want to archive this Lab? Members will still be able to read its history, but collaboration will be paused.')) return;
    await runAction(async () => {
      await api.patch(`/api/user/cbo-labs/${selectedLabId}/archive`, { status: nextStatus })
      await loadWorkspace(selectedLabId)
      await loadLabs()
    }, nextStatus === 'archived' ? 'Lab archived. Members can still read its history.' : 'Lab restored.')
  }

  const removeMember = async (memberId) => {
    await runAction(async () => {
      await api.delete(`/api/user/cbo-labs/${selectedLabId}/members/${memberId}`)
      await loadWorkspace(selectedLabId)
    }, 'Member removed from the Lab.')
  }

  const selectSearchResult = (result) => {
    setActiveTab(result.type === 'message' || result.type === 'file' ? 'messages' : result.type === 'task' ? 'tasks' : 'announcements')
    setWorkspaceSearch('')
    setSearchResults([])
  }

  useEffect(() => {
    if (messageScrollRef.current) messageScrollRef.current.scrollTop = messageScrollRef.current.scrollHeight
  }, [messages.length, selectedLabId])

  const activeLab = workspace?.lab
  const canManage = Boolean(workspace?.canManage)
  const isOwner = workspace?.membership?.role === 'owner'
  const isArchived = activeLab?.status === 'archived'

  return (
    <section className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3 sm:px-4'>
      <header className={`${surface} flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5 sm:py-4`} style={cardRadius}>
        <div>
          <div className='flex items-center gap-2'>
            <span className='grid size-9 place-items-center bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300' style={chipRadius}><FlaskConical className='size-4' /></span>
            <h1 className='text-[20px] font-semibold tracking-tight text-gray-900 dark:text-white'>CBO-Lab</h1>
          </div>
          <p className='mt-1 text-[12px] text-gray-500 dark:text-gray-400'>Collaborate on projects, share updates, and keep Lab work together.</p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          {isTeacher ? <button type='button' className={primaryButton} onClick={() => setCreateOpen((open) => !open)}><Plus className='size-3.5' /> Create a Lab</button> : null}
          <form onSubmit={submitJoin} className='flex items-center gap-1.5'>
            <input className={`${field} w-36 uppercase sm:w-44`} value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder='Joining code' aria-label='Lab joining code' maxLength={32} />
            <button type='submit' className={softButton} disabled={busy || !joinCode.trim()}><Link2 className='size-3.5' /> Join</button>
          </form>
        </div>
      </header>

      {generatedCode ? (
        <aside className={`${surface} flex flex-wrap items-center justify-between gap-3 border-blue-200 bg-blue-50/60 p-3 dark:border-blue-400/20 dark:bg-blue-500/10`} style={cardRadius}>
          <div><p className='text-[12px] font-semibold text-gray-900 dark:text-white'>New joining code</p><p className='mt-1 font-mono text-[16px] font-bold tracking-[0.16em] text-blue-700 dark:text-blue-300'>{generatedCode}</p><p className='mt-1 text-[10px] text-gray-500 dark:text-gray-400'>Copy and share securely. This code expires after 30 days.</p></div>
          <button type='button' onClick={() => copyInviteCode()} className={softButton}><Copy className='size-3.5' /> Copy code</button>
        </aside>
      ) : null}

      {createOpen && isTeacher ? (
        <form onSubmit={submitCreateLab} className={`${surface} grid gap-3 p-4 sm:grid-cols-2`} style={cardRadius}>
          <div className='sm:col-span-2'><h2 className='text-[14px] font-semibold text-gray-900 dark:text-white'>Create a Lab</h2><p className='mt-1 text-[11px] text-gray-500 dark:text-gray-400'>You will be its owner. Joining codes are secure and expire in 30 days. Each Lab stays active for four years, then is automatically removed.</p></div>
          <label className='space-y-1 text-[11px] font-medium text-gray-600 dark:text-gray-300'>Lab name<input required maxLength={100} className={field} value={createForm.name} onChange={(event) => setCreateForm({ ...createForm, name: event.target.value })} placeholder='e.g. Science Fair Team' /></label>
          <label className='space-y-1 text-[11px] font-medium text-gray-600 dark:text-gray-300'>Purpose<select className={field} value={createForm.purpose} onChange={(event) => setCreateForm({ ...createForm, purpose: event.target.value })}>{purposes.map((purpose) => <option key={purpose}>{purpose}</option>)}</select></label>
          <label className='space-y-1 text-[11px] font-medium text-gray-600 dark:text-gray-300 sm:col-span-2'>Description<textarea rows={2} maxLength={2000} className={field} value={createForm.description} onChange={(event) => setCreateForm({ ...createForm, description: event.target.value })} placeholder='What is this Lab working on?' /></label>
          <label className='space-y-1 text-[11px] font-medium text-gray-600 dark:text-gray-300'>Optional project deadline<input type='date' className={field} value={createForm.deadline} onChange={(event) => setCreateForm({ ...createForm, deadline: event.target.value || '' })} /></label>
          <div className='flex items-end justify-end gap-2'><button type='button' className={softButton} onClick={() => setCreateOpen(false)}>Cancel</button><button className={primaryButton} disabled={busy}><Plus className='size-3.5' /> Create Lab</button></div>
        </form>
      ) : null}

      {error ? <div role='alert' className='flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200' style={chipRadius}><span>{error}</span><button type='button' aria-label='Dismiss error' onClick={() => setError('')}><X className='size-3.5' /></button></div> : null}
      {notice ? <div role='status' className='flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200' style={chipRadius}><span>{notice}</span><button type='button' aria-label='Dismiss message' onClick={() => setNotice('')}><X className='size-3.5' /></button></div> : null}

      <div className='grid min-h-[36rem] gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(15rem,0.72fr)_minmax(0,1.75fr)]'>
        <aside className={`${surface} flex min-h-[20rem] min-h-0 flex-col gap-3 p-3 sm:p-4`} style={cardRadius}>
          <div className='flex items-start justify-between gap-2'><div><h2 className='text-[14px] font-semibold text-gray-900 dark:text-white'>Your Labs</h2><p className='mt-1 text-[10px] text-gray-500 dark:text-gray-400'>Joined workspaces and unread activity.</p></div><span className='rounded-full bg-gray-100 px-2 py-1 text-[10px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300'>{labs.length}</span></div>
          <label className='relative block'><Search className='pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-gray-400' /><input className={`${field} pl-9`} value={labSearch} onChange={(event) => setLabSearch(event.target.value)} placeholder='Search your Labs' aria-label='Search your Labs' /></label>
          {loadingLabs ? <p className='text-[11px] text-gray-500 dark:text-gray-400'>Loading Labs…</p> : null}
          {!loadingLabs && !labs.length ? <div className='grid flex-1 place-items-center px-4 py-8 text-center'><div><FlaskConical className='mx-auto size-6 text-blue-500' /><p className='mt-3 text-[12px] font-semibold text-gray-900 dark:text-white'>No Labs yet</p><p className='mt-1 text-[10px] text-gray-500 dark:text-gray-400'>Join with a code, or create a Lab if you are a teacher.</p></div></div> : null}
          <ul className='min-h-0 space-y-2 overflow-y-auto pr-1'>
            {labs.map((lab) => {
              const selected = lab.id === selectedLabId
              return <li key={lab.id}><button type='button' onClick={() => { setSelectedLabId(lab.id); setActiveTab('messages') }} aria-pressed={selected} className={`flex w-full items-center gap-3 border p-3 text-left transition ${selected ? 'border-blue-300 bg-blue-50 dark:border-blue-400/40 dark:bg-blue-500/10' : 'border-gray-100 bg-gray-50/70 hover:bg-blue-50/60 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-blue-500/10'}`} style={cardRadius}>
                <span className='grid size-9 shrink-0 place-items-center bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300' style={chipRadius}><FlaskConical className='size-4' /></span>
                <span className='min-w-0 flex-1'><span className='block truncate text-[12px] font-semibold text-gray-900 dark:text-white'>{lab.name}</span><span className='mt-0.5 block truncate text-[10px] text-gray-500 dark:text-gray-400'>{lab.purpose} · {lab.membership?.role === 'owner' ? 'Owner' : 'Member'}</span></span>
                {lab.unreadCount > 0 ? <span className='grid min-w-5 place-items-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white'>{lab.unreadCount > 99 ? '99+' : lab.unreadCount}</span> : null}
              </button></li>
            })}
          </ul>
          <p className='border-t border-gray-100 pt-2 text-[9px] text-gray-400 dark:border-white/10'>Labs are separate from academic and fee records.</p>
        </aside>

        <section className={`${surface} flex min-h-[28rem] min-h-0 flex-col p-3 sm:p-4`} style={cardRadius}>
          {!selectedLabId ? (
            <div className='grid min-h-[24rem] flex-1 place-items-center text-center'><div><FlaskConical className='mx-auto size-8 text-blue-500' /><h2 className='mt-3 text-[14px] font-semibold text-gray-900 dark:text-white'>Choose a Lab to start</h2><p className='mt-1 max-w-sm text-[11px] text-gray-500 dark:text-gray-400'>Open a workspace from the list, or enter a joining code above.</p></div></div>
          ) : loadingWorkspace || workspace?.lab?.id !== selectedLabId ? (
            <div className='grid min-h-[24rem] flex-1 place-items-center text-[12px] text-gray-500 dark:text-gray-400'><LoaderCircle className='mr-2 inline size-4 animate-spin' /> Loading Lab…</div>
          ) : activeLab ? (
            <>
              <header className='flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-3 dark:border-white/10'>
                <div className='min-w-0'><div className='flex flex-wrap items-center gap-2'><h2 className='truncate text-[16px] font-semibold text-gray-900 dark:text-white'>{activeLab.name}</h2><span className='rounded-full bg-blue-50 px-2 py-1 text-[9px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'>{activeLab.purpose}</span>{isArchived ? <span className='rounded-full bg-amber-50 px-2 py-1 text-[9px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'>Archived</span> : null}</div><p className='mt-1 max-w-2xl text-[10px] text-gray-500 dark:text-gray-400'>{activeLab.description || 'A collaborative workspace for this group.'} · Owner: {activeLab.owner?.name || 'Teacher'} · {workspace.members?.length || 0} members</p></div>
                <div className='flex flex-wrap gap-1.5'>
                  {isOwner && !isArchived ? <button type='button' className={softButton} onClick={copyCurrentInviteCode} disabled={busy}><Copy className='size-3.5' /> Copy code</button> : null}
                  {canManage ? <button type='button' className={softButton} onClick={rotateCode} disabled={busy}><Link2 className='size-3.5' /> New code</button> : null}
                  {canManage ? <button type='button' className={softButton} onClick={revokeCode} disabled={busy}><ShieldCheck className='size-3.5' /> Revoke code</button> : null}
                  {canManage ? <button type='button' className={softButton} onClick={toggleArchive} disabled={busy}><Archive className='size-3.5' /> {isArchived ? 'Restore' : 'Archive'}</button> : null}
                  {workspace.membership && !isOwner ? <button type='button' className={`${softButton} text-rose-600 dark:text-rose-300`} onClick={leaveLab} disabled={busy}>Leave</button> : null}
                </div>
              </header>
              {canManage && generatedCode ? <div className='mt-2 flex items-center justify-between rounded-xl bg-blue-50 px-3 py-2 dark:bg-blue-500/10' style={chipRadius}><span className='font-mono text-[11px] font-bold tracking-[0.12em] text-blue-700 dark:text-blue-300'>{generatedCode}</span><button type='button' onClick={() => copyInviteCode()} className='text-[10px] font-semibold text-blue-700 dark:text-blue-300'><Copy className='mr-1 inline size-3' />Copy</button></div> : null}
              <div className='mt-3 flex flex-wrap gap-1 border-b border-gray-100 pb-2 dark:border-white/10'>
                {tabs.map(({ id, label, icon: Icon }) => <button key={id} type='button' onClick={() => setActiveTab(id)} aria-pressed={activeTab === id} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[10px] font-semibold transition ${activeTab === id ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5'}`}><Icon className='size-3.5' />{label}{id === 'activity' && labs.find((lab) => lab.id === selectedLabId)?.unreadCount ? <span className='rounded-full bg-rose-500 px-1.5 text-[8px] text-white'>{labs.find((lab) => lab.id === selectedLabId).unreadCount}</span> : null}</button>)}
                <div className='relative ml-auto min-w-40 flex-1 sm:max-w-56'><Search className='pointer-events-none absolute top-1/2 left-2.5 size-3 -translate-y-1/2 text-gray-400' /><input className={`${field} py-1.5 pl-8`} value={workspaceSearch} onChange={(event) => setWorkspaceSearch(event.target.value)} placeholder='Search this Lab' aria-label='Search this Lab' /></div>
              </div>
              {workspaceSearch.trim().length >= 2 && searchResults.length ? <div className='mt-2 max-h-36 overflow-y-auto rounded-xl border border-gray-100 bg-gray-50 p-2 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><p className='px-1 pb-1 text-[9px] font-semibold uppercase tracking-wide text-gray-400'>Search results</p>{searchResults.map((result) => <button key={`${result.type}-${result.id}`} type='button' onClick={() => selectSearchResult(result)} className='block w-full rounded-lg px-2 py-1.5 text-left hover:bg-white dark:hover:bg-white/5'><span className='mr-2 rounded bg-blue-50 px-1.5 py-0.5 text-[8px] font-semibold uppercase text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'>{result.type}</span><span className='text-[10px] font-semibold text-gray-800 dark:text-gray-200'>{result.title}</span><span className='ml-2 text-[9px] text-gray-500'>{result.snippet?.slice(0, 90)}</span></button>)}</div> : null}

              <div className='min-h-0 flex-1 overflow-y-auto pt-3'>
                {activeTab === 'messages' ? (
                  <div className='flex min-h-[26rem] flex-col'>
                    {hasOlderMessages ? <button type='button' onClick={loadOlderMessages} className='mx-auto mb-2 text-[10px] font-semibold text-blue-700 dark:text-blue-300' disabled={busy}>Load older messages</button> : null}
                    <div ref={messageScrollRef} className='min-h-0 flex-1 space-y-2 overflow-y-auto pr-1'>
                      {!messages.length ? <div className='grid min-h-48 place-items-center text-center text-[11px] text-gray-500 dark:text-gray-400'>No messages yet. Start the conversation.</div> : messages.map((message) => {
                        const own = message.authorKey === principalKey
                        const reactionCounts = (message.reactions || []).reduce((acc, reaction) => { acc[reaction.emoji] = (acc[reaction.emoji] || 0) + 1; return acc }, {})
                        return <article key={message.id} className={`max-w-[94%] border px-3 py-2.5 ${own ? 'ml-auto border-blue-100 bg-blue-50/70 dark:border-blue-400/20 dark:bg-blue-500/10' : 'border-gray-100 bg-gray-50 dark:border-white/10 dark:bg-white/[0.03]'}`} style={chipRadius}>
                          <div className='flex items-center justify-between gap-3'><p className='truncate text-[10px] font-semibold text-gray-800 dark:text-gray-200'>{message.author?.name || 'Lab member'}{own ? ' · You' : ''}</p><time className='shrink-0 text-[8px] text-gray-400'>{formatDate(message.createdAt)}</time></div>
                          <p className='mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-gray-700 dark:text-gray-200'>{message.content}</p>{message.attachments?.length ? <div className='mt-2 space-y-1.5'>{message.attachments.map((file) => <div key={file.id} className='flex items-center gap-2 rounded-lg border border-gray-200/70 bg-white/70 px-2.5 py-1.5 dark:border-white/10 dark:bg-white/[0.04]' style={chipRadius}><FileText className='size-3.5 shrink-0 text-blue-600 dark:text-blue-300' /><span className='min-w-0 flex-1 truncate text-[9px] text-gray-700 dark:text-gray-200'>{file.fileName}</span><span className='shrink-0 text-[8px] text-gray-400'>{formatSize(file.size)}</span><button type='button' onClick={() => downloadFile(file.id, file.fileName)} className='shrink-0 text-[9px] font-semibold text-blue-700 dark:text-blue-300'>Download</button></div>)}</div> : null}
                          {message.replyTo ? <p className='mt-1 text-[8px] text-gray-400'>Reply to an earlier message</p> : null}
                          <div className='mt-2 flex flex-wrap items-center gap-1.5'>
                            {Object.entries(reactionCounts).map(([emoji, count]) => <button key={emoji} type='button' onClick={() => reactToMessage(message.id, emoji)} className='rounded-full border border-gray-200 bg-white px-2 py-0.5 text-[9px] dark:border-white/10 dark:bg-white/5'>{emoji} {count}</button>)}
                            {!message.deleted ? <button type='button' onClick={() => setReplyTarget(message)} className='text-[9px] text-gray-400 hover:text-blue-600'>Reply</button> : null}
                            {!message.deleted && (own || canManage) ? <button type='button' onClick={() => deleteMessage(message.id)} className='text-[9px] text-gray-400 hover:text-rose-600'>Remove</button> : null}
                            {!message.deleted ? allowedReactions.map((emoji) => <button key={emoji} type='button' onClick={() => reactToMessage(message.id, emoji)} aria-label={`React ${emoji}`} className='text-[10px] opacity-60 hover:opacity-100'>{emoji}</button>) : null}
                          </div>
                        </article>
                      })}
                    </div>
                    {replyTarget ? <div className='mt-2 flex items-center justify-between rounded-lg bg-blue-50 px-3 py-1.5 text-[9px] text-blue-700 dark:bg-blue-500/10 dark:text-blue-300' style={chipRadius}>Replying to {replyTarget.author?.name}<button type='button' aria-label='Cancel reply' onClick={() => setReplyTarget(null)}><X className='size-3' /></button></div> : null}
                    {pendingFiles.length ? <div className='mt-2 flex flex-wrap gap-1.5'>{pendingFiles.map((file, index) => <span key={`${file.name}-${index}`} className='inline-flex max-w-full items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[9px] text-blue-800 dark:bg-blue-500/10 dark:text-blue-200'><span className='max-w-44 truncate'>{file.name}</span><button type='button' aria-label={`Remove ${file.name}`} onClick={() => setPendingFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X className='size-3' /></button></span>)}</div> : null}
                    <input ref={fileInputRef} type='file' multiple hidden accept='.jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt' onChange={selectAttachments} /><form onSubmit={sendMessage} className='mt-2 flex items-end gap-2 border-t border-gray-100 pt-2 dark:border-white/10'><button type='button' aria-label='Attach files' title='Attach files' onClick={() => fileInputRef.current?.click()} disabled={isArchived || !workspace.membership || pendingFiles.length >= 5} className={`${softButton} h-9 w-10 shrink-0 px-0`}><Paperclip className='size-4' /></button><textarea rows={2} maxLength={5000} className={`${field} resize-y`} value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder={isArchived ? 'This Lab is archived and read-only.' : 'Write a message…'} disabled={isArchived || !workspace.membership} /><button type='submit' aria-label='Send message' className={`${primaryButton} h-9`} disabled={busy || (!messageText.trim() && !pendingFiles.length) || isArchived || !workspace.membership}><Send className='size-3.5' /></button></form>
                  </div>
                ) : null}

                {activeTab === 'tasks' ? <div className='space-y-3'>
                  {canManage && !isArchived ? <form onSubmit={createTask} className='grid gap-2 rounded-xl border border-gray-100 bg-gray-50 p-3 sm:grid-cols-2 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white sm:col-span-2'>Add a task</h3><input required maxLength={160} className={field} placeholder='Task title' value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} /><select className={field} value={taskForm.memberId} onChange={(event) => setTaskForm({ ...taskForm, memberId: event.target.value })}><option value=''>Unassigned</option>{(workspace.members || []).map((member) => <option key={member.id} value={member.id}>{member.person?.name}</option>)}</select><textarea rows={2} className={field} placeholder='Description (optional)' value={taskForm.description} onChange={(event) => setTaskForm({ ...taskForm, description: event.target.value })} /><input type='date' className={field} value={taskForm.dueAt} onChange={(event) => setTaskForm({ ...taskForm, dueAt: event.target.value })} /><button className={`${primaryButton} sm:col-span-2`} disabled={busy}><Plus className='size-3.5' />Add task</button></form> : null}
                  {!workspace.tasks?.length ? <EmptyState icon={ClipboardList} title='No tasks yet' detail='Tasks set by the Lab owner will appear here.' /> : <ul className='space-y-2'>{workspace.tasks.map((task) => <li key={task.id} className='flex flex-wrap items-center gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><span className='grid size-8 shrink-0 place-items-center bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300' style={chipRadius}><ClipboardList className='size-3.5' /></span><div className='min-w-0 flex-1'><p className='text-[11px] font-semibold text-gray-900 dark:text-white'>{task.title}</p>{task.description ? <p className='mt-0.5 text-[10px] text-gray-600 dark:text-gray-400'>{task.description}</p> : null}<p className='mt-1 text-[9px] text-gray-400'>{task.assignedTo?.person?.name ? `Assigned to ${task.assignedTo.person.name}` : 'Unassigned'}{task.dueAt ? ` · Due ${formatDate(task.dueAt, { month: 'short', day: 'numeric' })}` : ''}</p></div><select aria-label={`Status for ${task.title}`} className={`${field} w-32`} value={task.status} onChange={(event) => changeTaskStatus(task.id, event.target.value)} disabled={isArchived || (!canManage && task.assignedTo?.id !== workspace.membership?.id)}><option value='todo'>To do</option><option value='in_progress'>In progress</option><option value='done'>Done</option></select></li>)}</ul>}
                </div> : null}

                {activeTab === 'announcements' ? <div className='space-y-3'><p className='rounded-lg bg-amber-50 px-3 py-2 text-[10px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200' style={chipRadius}>Announcements are important updates from the Lab owner, shown separately from everyday chat messages.</p>
                  {canManage && !isArchived ? <form onSubmit={createAnnouncement} className='space-y-2 rounded-xl border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white'>Publish an announcement</h3><input required maxLength={160} className={field} placeholder='Announcement title' value={announcementForm.title} onChange={(event) => setAnnouncementForm({ ...announcementForm, title: event.target.value })} /><textarea required rows={3} maxLength={4000} className={field} placeholder='Write an update for members…' value={announcementForm.body} onChange={(event) => setAnnouncementForm({ ...announcementForm, body: event.target.value })} /><button className={primaryButton} disabled={busy}><Send className='size-3.5' />Publish</button></form> : null}
                  {!workspace.announcements?.length ? <EmptyState icon={Bell} title='No announcements' detail='Important Lab updates will be posted here.' /> : <ul className='space-y-2'>{workspace.announcements.map((announcement) => <li key={announcement.id} className='border border-amber-100 bg-amber-50/60 p-3 dark:border-amber-400/15 dark:bg-amber-500/[0.06]' style={chipRadius}><div className='flex items-start justify-between gap-2'><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white'>{announcement.title}</h3><time className='shrink-0 text-[8px] text-gray-400'>{formatDate(announcement.createdAt)}</time></div><p className='mt-2 whitespace-pre-wrap text-[10px] leading-relaxed text-gray-700 dark:text-gray-300'>{announcement.body}</p><p className='mt-2 text-[9px] text-gray-400'>Posted by {announcement.author?.name || 'Lab owner'}</p></li>)}</ul>}
                </div> : null}

                {activeTab === 'members' ? <div className='space-y-2'>{(workspace.members || []).map((member) => <div key={member.id} className='flex items-center gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><span className='grid size-8 shrink-0 place-items-center overflow-hidden bg-violet-50 text-[10px] font-bold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300' style={chipRadius}>{member.person?.photo ? <img src={member.person.photo} alt='' className='size-full object-cover' /> : (member.person?.name || '?').slice(0, 1).toUpperCase()}</span><div className='min-w-0 flex-1'><p className='truncate text-[11px] font-semibold text-gray-900 dark:text-white'>{member.person?.name || 'Lab member'}{member.principalKey === principalKey ? ' · You' : ''}</p><p className='text-[9px] text-gray-400'>{member.role === 'owner' ? 'Lab owner' : 'Member'} · Joined {formatDate(member.joinedAt, { month: 'short', day: 'numeric', year: 'numeric' })}</p></div>{member.role === 'owner' ? <span className='rounded-full bg-blue-50 px-2 py-1 text-[8px] font-semibold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'>Owner</span> : null}{canManage && member.role !== 'owner' ? <button type='button' onClick={() => removeMember(member.id)} className='text-[9px] font-semibold text-rose-600 dark:text-rose-300'>Remove</button> : null}</div>)}</div> : null}

                {activeTab === 'activity' ? <div className='space-y-2'>{!workspace.recentActivity?.length ? <EmptyState icon={Activity} title='No recent activity' detail='New messages, tasks, shared files, and announcements will show up here.' /> : workspace.recentActivity.map((item) => <article key={item.id} className='flex items-start gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><span className='mt-0.5 grid size-7 shrink-0 place-items-center bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300' style={chipRadius}><Activity className='size-3.5' /></span><div className='min-w-0 flex-1'><p className='text-[10px] text-gray-800 dark:text-gray-200'><span className='font-semibold'>{item.actor?.name || 'Lab activity'}</span> · {item.summary}</p><time className='mt-1 block text-[9px] text-gray-400'>{formatDate(item.createdAt)}</time></div></article>)}</div> : null}
              </div>
              {!workspace.membership ? <div className='mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-800 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200' style={chipRadius}>Administrator oversight view. Join with the Lab code to participate in live collaboration.</div> : null}
            </>
          ) : <div className='grid min-h-[22rem] flex-1 place-items-center text-center text-[11px] text-gray-500 dark:text-gray-400'>This Lab is not available to your account.</div>}
        </section>
      </div>
    </section>
  )
}

const EmptyState = ({ icon: Icon, title, detail }) => <div className='grid min-h-44 place-items-center rounded-xl bg-gray-50 px-4 py-8 text-center dark:bg-white/[0.03]' style={chipRadius}><div><Icon className='mx-auto size-5 text-blue-500' /><h3 className='mt-2 text-[11px] font-semibold text-gray-800 dark:text-gray-200'>{title}</h3><p className='mt-1 text-[10px] text-gray-500 dark:text-gray-400'>{detail}</p></div></div>

export default CboLab
