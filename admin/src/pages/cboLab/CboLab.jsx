import { useCallback, useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import {
  Activity, Archive, Bell, ClipboardList, Copy, FileText,
  FlaskConical, Link2, LoaderCircle, MessageCircle, Paperclip, Plus,
  Search, Send, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react'
import { api, getErrorMessage } from '../../lib/api'
import { getToken } from '../../lib/auth'

const cardRadius = { borderRadius: '1.6rem 0.45rem 1.6rem 0.45rem' }
const chipRadius = { borderRadius: '0.95rem 0.3rem 0.95rem 0.3rem' }
const surface = 'border border-gray-200/70 bg-white shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528]'
const field = 'form-field w-full rounded-lg px-3 py-2 text-[12px] text-gray-800 dark:text-gray-100'
const button = 'inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] font-semibold text-gray-700 transition hover:bg-gray-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-gray-200 dark:hover:bg-white/[0.08]'
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-400'
const tabs = [
  { id: 'messages', label: 'Messages', icon: MessageCircle },
  { id: 'tasks', label: 'Tasks', icon: ClipboardList },
  { id: 'announcements', label: 'Announcements', icon: Sparkles },
  { id: 'members', label: 'Members', icon: Users },
  { id: 'activity', label: 'Activity', icon: Activity },
]
const formatDate = (value) => value ? new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'No date'
const formatSize = (bytes = 0) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`

const CboLab = () => {
  const admin = useSelector((state) => state.user.user)
  const principalKey = admin?._id || admin?.id ? `admin:${admin._id || admin.id}` : ''
  const [labs, setLabs] = useState([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('active')
  const [labPage, setLabPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [selectedLabId, setSelectedLabId] = useState('')
  const [workspace, setWorkspace] = useState(null)
  const [messages, setMessages] = useState([])
  const [olderCursor, setOlderCursor] = useState(null)
  const [hasOlder, setHasOlder] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingWorkspace, setLoadingWorkspace] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [generatedCode, setGeneratedCode] = useState('')
  const [activeTab, setActiveTab] = useState('messages')
  const [messageText, setMessageText] = useState('')
  const [pendingFiles, setPendingFiles] = useState([])
  const [taskForm, setTaskForm] = useState({ title: '', description: '', dueAt: '', memberId: '' })
  const [announcementForm, setAnnouncementForm] = useState({ title: '', body: '' })
  const [workspaceSearch, setWorkspaceSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const fileRef = useRef(null)
  const messageScrollRef = useRef(null)

  const loadLabs = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await api.get('/api/admin/cbo-labs', { params: { search: search.trim(), status: statusFilter, page: labPage, limit: 50 } })
      setLabs(data.labs || [])
      const nextTotalPages = Math.max(1, Number(data.pages) || 1)
      setTotalPages(nextTotalPages)
      setLabPage((current) => Math.min(current, nextTotalPages))
      setSelectedLabId((current) => current || data.labs?.[0]?.id || '')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter, labPage])

  const loadWorkspace = useCallback(async (labId) => {
    const { data } = await api.get(`/api/admin/cbo-labs/${labId}`)
    setWorkspace(data)
    return data
  }, [])

  const loadMessages = useCallback(async (labId, before = '') => {
    const { data } = await api.get(`/api/admin/cbo-labs/${labId}/messages`, { params: { limit: 40, ...(before ? { before } : {}) } })
    setMessages((current) => {
      if (!before) return data.messages || []
      const seen = new Set(current.map((item) => item.id))
      return [...(data.messages || []).filter((item) => !seen.has(item.id)), ...current]
    })
    setHasOlder(Boolean(data.hasMore))
    setOlderCursor(data.nextCursor || null)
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
      api.get(`/api/admin/cbo-labs/${selectedLabId}`),
      api.get(`/api/admin/cbo-labs/${selectedLabId}/messages`, { params: { limit: 40 } }),
    ]).then(async ([details, history]) => {
      if (!live) return
      setWorkspace(details.data)
      setMessages(history.data.messages || [])
      setHasOlder(Boolean(history.data.hasMore))
      setOlderCursor(history.data.nextCursor || null)
      if (details.data.membership) {
        await api.post(`/api/admin/cbo-labs/${selectedLabId}/read`).catch(() => {})
        await loadLabs()
      }
    }).catch((requestError) => {
      if (live) {
        setWorkspace(null)
        setMessages([])
        setError(getErrorMessage(requestError))
      }
    }).finally(() => {
      if (live) setLoadingWorkspace(false)
    })
    return () => { live = false }
  }, [selectedLabId, loadLabs])

  useEffect(() => {
    if (!selectedLabId || !workspace?.membership?.id) return undefined
    const controller = new AbortController()
    let cancelled = false
    const connect = async () => {
      try {
        const token = getToken()
        if (!token) return
        const response = await fetch(`${api.defaults.baseURL}/api/admin/cbo-labs/${selectedLabId}/events`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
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
            if (!frame.split('\n').some((line) => line.trim() === 'event: activity')) continue
            const dataLine = frame.split('\n').find((line) => line.startsWith('data:'))
            if (!dataLine) continue
            const event = JSON.parse(dataLine.slice(5).trim())
            if (['message', 'message_updated', 'reaction'].includes(event.type) && event.message) {
              setMessages((current) => {
                const items = new Map(current.map((item) => [item.id, item]))
                items.set(event.message.id, event.message)
                return [...items.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
              })
            } else if (event.type === 'message_removed') {
              await loadMessages(selectedLabId)
            }
            if (!['message', 'message_updated', 'reaction'].includes(event.type)) await loadWorkspace(selectedLabId).catch(() => {})
            await loadLabs()
          }
        }
      } catch (streamError) {
        if (!cancelled && streamError.name !== 'AbortError') console.warn('CBO-Lab live connection ended.', streamError)
      }
    }
    connect()
    return () => { cancelled = true; controller.abort() }
  }, [selectedLabId, workspace?.membership?.id, loadLabs, loadMessages, loadWorkspace])

  useEffect(() => {
    if (!selectedLabId || workspaceSearch.trim().length < 2) {
      return undefined
    }
    let live = true
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get(`/api/admin/cbo-labs/${selectedLabId}/search`, { params: { q: workspaceSearch.trim() } })
        if (live) setSearchResults(data.results || [])
      } catch {
        if (live) setSearchResults([])
      }
    }, 220)
    return () => { live = false; window.clearTimeout(timer) }
  }, [selectedLabId, workspaceSearch])

  const act = async (action, message = '') => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      if (message) setNotice(message)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setBusy(false)
    }
  }

  const joinLab = async (event) => {
    event.preventDefault()
    await act(async () => {
      const { data } = await api.post('/api/admin/cbo-labs/join', { code: joinCode })
      setSelectedLabId(data.lab.id)
      setJoinCode('')
      await loadLabs()
    }, 'Administrator joined the Lab.')
  }

  const manageCode = async (revoke = false) => {
    if (revoke && !window.confirm('Are you sure you want to revoke this Lab’s joining code? Anyone trying to join with the current code will no longer be able to use it.')) return;
    if (!revoke && !window.confirm('Generate a new joining code? The current code will stop working immediately.')) return;
    await act(async () => {
      if (revoke) {
        await api.delete(`/api/admin/cbo-labs/${selectedLabId}/invite-code`)
        setGeneratedCode('')
        setNotice('Joining code revoked.')
      } else {
        const { data } = await api.post(`/api/admin/cbo-labs/${selectedLabId}/invite-code`)
        setGeneratedCode(data.inviteCode)
        setNotice('New code generated; the previous code no longer works.')
      }
      await loadWorkspace(selectedLabId)
    })
  }

  const toggleArchive = async () => {
    const nextStatus = workspace?.lab?.status === 'archived' ? 'active' : 'archived'
    if (nextStatus === 'archived' && !window.confirm('Are you sure you want to archive this Lab? Members will still be able to read its history, but collaboration will be paused.')) return;
    await act(async () => {
      await api.patch(`/api/admin/cbo-labs/${selectedLabId}/archive`, { status: nextStatus })
      await loadWorkspace(selectedLabId)
      await loadLabs()
    }, nextStatus === 'archived' ? 'Lab archived. History remains available.' : 'Lab restored.')
  }

  const sendMessage = async (event) => {
    event.preventDefault()
    const content = messageText.trim()
    if ((!content && !pendingFiles.length) || !workspace?.membership) return
    await act(async () => {
      const formData = new FormData()
      formData.append('content', content)
      pendingFiles.forEach((file) => formData.append('materials', file))
      const { data } = await api.post(`/api/admin/cbo-labs/${selectedLabId}/messages`, formData)
      setMessages((current) => current.some((item) => item.id === data.message.id) ? current : [...current, data.message])
      setMessageText('')
      setPendingFiles([])
      if (fileRef.current) fileRef.current.value = ''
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

  const olderMessages = async () => {
    if (olderCursor) await act(() => loadMessages(selectedLabId, olderCursor))
  }

  const createTask = async (event) => {
    event.preventDefault()
    await act(async () => {
      await api.post(`/api/admin/cbo-labs/${selectedLabId}/tasks`, taskForm)
      setTaskForm({ title: '', description: '', dueAt: '', memberId: '' })
      await loadWorkspace(selectedLabId)
      await loadLabs()
    }, 'Task created.')
  }

  const updateTask = async (taskId, status) => act(async () => {
    await api.patch(`/api/admin/cbo-labs/${selectedLabId}/tasks/${taskId}`, { status })
    await loadWorkspace(selectedLabId)
  })

  const createAnnouncement = async (event) => {
    event.preventDefault()
    await act(async () => {
      await api.post(`/api/admin/cbo-labs/${selectedLabId}/announcements`, announcementForm)
      setAnnouncementForm({ title: '', body: '' })
      await loadWorkspace(selectedLabId)
      await loadLabs()
    }, 'Announcement published.')
  }

  const downloadFile = async (fileId, fileName) => {
    try {
      const { data } = await api.get(`/api/admin/cbo-labs/${selectedLabId}/files/${fileId}/download`, { responseType: 'blob' })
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

  const removeMember = async (memberId) => act(async () => {
    await api.delete(`/api/admin/cbo-labs/${selectedLabId}/members/${memberId}`)
    await loadWorkspace(selectedLabId)
  }, 'Member removed.')

  const selectResult = (result) => {
    setActiveTab(result.type === 'message' || result.type === 'file' ? 'messages' : result.type === 'task' ? 'tasks' : 'announcements')
    setWorkspaceSearch('')
    setSearchResults([])
  }

  useEffect(() => {
    if (messageScrollRef.current) messageScrollRef.current.scrollTop = messageScrollRef.current.scrollHeight
  }, [messages.length, selectedLabId])

  const currentLab = workspace?.lab
  const member = Boolean(workspace?.membership)
  const archived = currentLab?.status === 'archived'

  return (
    <section className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3 sm:px-4'>
      <header className={`${surface} flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5 sm:py-4`} style={cardRadius}>
        <div><div className='flex items-center gap-2'><span className='grid size-9 place-items-center bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300' style={chipRadius}><FlaskConical className='size-4' /></span><h1 className='text-[20px] font-semibold tracking-tight text-gray-900 dark:text-white'>CBO-Lab oversight</h1></div><p className='mt-1 text-[12px] text-gray-500 dark:text-gray-400'>Review Labs, manage membership and access codes, and join a Lab to participate.</p></div>
        <form onSubmit={joinLab} className='flex items-center gap-1.5'><input className={`${field} w-36 uppercase sm:w-44`} value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder='Joining code' aria-label='Joining code' maxLength={32} /><button type='submit' className={button} disabled={busy || !joinCode.trim()}><Link2 className='size-3.5' />Join</button></form>
      </header>

      {generatedCode ? <aside className={`${surface} flex flex-wrap items-center justify-between gap-3 border-blue-200 bg-blue-50/60 p-3 dark:border-blue-400/20 dark:bg-blue-500/10`} style={cardRadius}><div><p className='text-[11px] font-semibold text-gray-900 dark:text-white'>New joining code</p><p className='mt-1 font-mono text-[15px] font-bold tracking-[0.15em] text-blue-700 dark:text-blue-300'>{generatedCode}</p><p className='mt-1 text-[9px] text-gray-500 dark:text-gray-400'>Copy the code now. It expires in 30 days.</p></div><button type='button' className={button} onClick={async () => { try { await navigator.clipboard.writeText(generatedCode); setNotice('Code copied.') } catch { setNotice(`Copy this code: ${generatedCode}`) } }}><Copy className='size-3.5' />Copy code</button></aside> : null}
      {error ? <div role='alert' className='flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200' style={chipRadius}><span>{error}</span><button type='button' onClick={() => setError('')} aria-label='Dismiss error'><X className='size-3.5' /></button></div> : null}
      {notice ? <div role='status' className='flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200' style={chipRadius}><span>{notice}</span><button type='button' onClick={() => setNotice('')} aria-label='Dismiss message'><X className='size-3.5' /></button></div> : null}

      <div className='grid min-h-[36rem] gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.7fr)]'>
        <aside className={`${surface} flex min-h-[20rem] min-h-0 flex-col gap-3 p-3 sm:p-4`} style={cardRadius}>
          <div className='flex items-start justify-between gap-2'><div><h2 className='text-[14px] font-semibold text-gray-900 dark:text-white'>Labs</h2><p className='mt-1 text-[10px] text-gray-500 dark:text-gray-400'>Admin oversight across workspaces.</p></div><span className='rounded-full bg-gray-100 px-2 py-1 text-[9px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300'>{labs.length}</span></div>
          <label className='relative block'><Search className='pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-gray-400' /><input className={`${field} pl-9`} value={search} onChange={(event) => { setLabPage(1); setSearch(event.target.value) }} placeholder='Search Lab name or purpose' aria-label='Search Labs' /></label>
          <select className={field} value={statusFilter} onChange={(event) => { setLabPage(1); setStatusFilter(event.target.value) }} aria-label='Filter Lab status'><option value='active'>Active Labs</option><option value='archived'>Archived Labs</option><option value='all'>All Labs</option></select>
          {loading ? <p className='text-[11px] text-gray-500 dark:text-gray-400'>Loading Labs…</p> : null}
          {!loading && !labs.length ? <p className='py-7 text-center text-[11px] text-gray-500 dark:text-gray-400'>No Labs found.</p> : null}
          <ul className='min-h-0 space-y-2 overflow-y-auto pr-1'>{labs.map((lab) => <li key={lab.id}><button type='button' onClick={() => { setSelectedLabId(lab.id); setActiveTab('messages') }} aria-pressed={lab.id === selectedLabId} className={`flex w-full items-center gap-3 border p-3 text-left transition ${lab.id === selectedLabId ? 'border-blue-300 bg-blue-50 dark:border-blue-400/40 dark:bg-blue-500/10' : 'border-gray-100 bg-gray-50/70 hover:bg-blue-50/60 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-blue-500/10'}`} style={cardRadius}><span className='grid size-9 shrink-0 place-items-center bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300' style={chipRadius}><FlaskConical className='size-4' /></span><span className='min-w-0 flex-1'><span className='block truncate text-[11px] font-semibold text-gray-900 dark:text-white'>{lab.name}</span><span className='mt-0.5 block truncate text-[9px] text-gray-500 dark:text-gray-400'>{lab.owner?.name || 'Teacher'} · {lab.memberCount} members</span></span>{lab.status === 'archived' ? <Archive className='size-3.5 text-amber-500' /> : null}</button></li>)}</ul>
          <div className='flex items-center justify-between border-t border-gray-100 pt-2 dark:border-white/10'><span className='text-[9px] text-gray-400'>Page {labPage} of {totalPages}</span><div className='flex gap-1'><button type='button' className={button} onClick={() => setLabPage((page) => Math.max(1, page - 1))} disabled={loading || labPage <= 1}>Previous</button><button type='button' className={button} onClick={() => setLabPage((page) => Math.min(totalPages, page + 1))} disabled={loading || labPage >= totalPages}>Next</button></div></div>
          <p className='border-t border-gray-100 pt-2 text-[9px] text-gray-400 dark:border-white/10'>Message history is visible to admins; posting and file downloads require Lab membership.</p>
        </aside>

        <section className={`${surface} flex min-h-[28rem] min-h-0 flex-col p-3 sm:p-4`} style={cardRadius}>
          {!selectedLabId ? <div className='grid min-h-[24rem] flex-1 place-items-center text-center'><div><FlaskConical className='mx-auto size-8 text-blue-500' /><h2 className='mt-3 text-[14px] font-semibold text-gray-900 dark:text-white'>Select a Lab</h2><p className='mt-1 text-[11px] text-gray-500 dark:text-gray-400'>Lab details and oversight tools appear here.</p></div></div> : loadingWorkspace || workspace?.lab?.id !== selectedLabId ? <div className='grid min-h-[24rem] flex-1 place-items-center text-[12px] text-gray-500 dark:text-gray-400'><LoaderCircle className='mr-2 inline size-4 animate-spin' />Loading Lab…</div> : currentLab ? <>
            <header className='flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-3 dark:border-white/10'><div className='min-w-0'><div className='flex flex-wrap items-center gap-2'><h2 className='truncate text-[16px] font-semibold text-gray-900 dark:text-white'>{currentLab.name}</h2><span className='rounded-full bg-blue-50 px-2 py-1 text-[9px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'>{currentLab.purpose}</span>{archived ? <span className='rounded-full bg-amber-50 px-2 py-1 text-[9px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'>Archived</span> : null}</div><p className='mt-1 max-w-2xl text-[10px] text-gray-500 dark:text-gray-400'>{currentLab.description || 'No description'} · Owner: {currentLab.owner?.name || 'Teacher'} · {workspace.members?.length || 0} members</p></div><div className='flex flex-wrap gap-1.5'><button type='button' className={button} onClick={() => manageCode(false)} disabled={busy}><Link2 className='size-3.5' />New code</button><button type='button' className={button} onClick={() => manageCode(true)} disabled={busy}><ShieldCheck className='size-3.5' />Revoke code</button><button type='button' className={button} onClick={toggleArchive} disabled={busy}><Archive className='size-3.5' />{archived ? 'Restore' : 'Archive'}</button></div></header>
            {member ? <div className='mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-[9px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' style={chipRadius}><CheckIcon />Admin account is a Lab member; collaboration actions are enabled.</div> : <div className='mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-800 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200' style={chipRadius}>Read-only oversight. Enter a valid joining code above to join and participate.</div>}
            <div className='mt-3 flex flex-wrap gap-1 border-b border-gray-100 pb-2 dark:border-white/10'>{tabs.map(({ id, label, icon: Icon }) => <button key={id} type='button' onClick={() => setActiveTab(id)} aria-pressed={activeTab === id} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[10px] font-semibold ${activeTab === id ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5'}`}><Icon className='size-3.5' />{label}</button>)}<div className='relative ml-auto min-w-40 flex-1 sm:max-w-56'><Search className='pointer-events-none absolute top-1/2 left-2.5 size-3 -translate-y-1/2 text-gray-400' /><input className={`${field} py-1.5 pl-8`} value={workspaceSearch} onChange={(event) => setWorkspaceSearch(event.target.value)} placeholder='Search this Lab' aria-label='Search this Lab' /></div></div>
            {workspaceSearch.trim().length >= 2 && searchResults.length ? <div className='mt-2 max-h-32 overflow-y-auto rounded-xl border border-gray-100 bg-gray-50 p-2 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}>{searchResults.map((item) => <button key={`${item.type}-${item.id}`} type='button' onClick={() => selectResult(item)} className='block w-full rounded-lg px-2 py-1.5 text-left hover:bg-white dark:hover:bg-white/5'><span className='mr-2 rounded bg-blue-50 px-1.5 py-0.5 text-[8px] font-semibold uppercase text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'>{item.type}</span><span className='text-[10px] font-semibold text-gray-800 dark:text-gray-200'>{item.title}</span><span className='ml-2 text-[9px] text-gray-500'>{item.snippet?.slice(0, 80)}</span></button>)}</div> : null}
            <div className='min-h-0 flex-1 overflow-y-auto pt-3'>
              {activeTab === 'messages' ? <div className='flex min-h-[26rem] flex-col'>{hasOlder ? <button type='button' onClick={olderMessages} className='mx-auto mb-2 text-[10px] font-semibold text-blue-700 dark:text-blue-300' disabled={busy}>Load older messages</button> : null}<div ref={messageScrollRef} className='min-h-0 flex-1 space-y-2 overflow-y-auto pr-1'>{messages.length ? messages.map((message) => <article key={message.id} className='max-w-[94%] border border-gray-100 bg-gray-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><div className='flex items-center justify-between gap-3'><p className='text-[10px] font-semibold text-gray-800 dark:text-gray-200'>{message.author?.name || 'Lab member'}</p><time className='text-[8px] text-gray-400'>{formatDate(message.createdAt)}</time></div><p className='mt-1 whitespace-pre-wrap break-words text-[11px] text-gray-700 dark:text-gray-200'>{message.content}</p>{message.attachments?.length ? <div className='mt-2 space-y-1.5'>{message.attachments.map((file) => <div key={file.id} className='flex items-center gap-2 rounded-lg border border-gray-200/70 bg-white/70 px-2.5 py-1.5 dark:border-white/10 dark:bg-white/[0.04]' style={chipRadius}><FileText className='size-3.5 shrink-0 text-blue-600 dark:text-blue-300' /><span className='min-w-0 flex-1 truncate text-[9px] text-gray-700 dark:text-gray-200'>{file.fileName}</span><span className='shrink-0 text-[8px] text-gray-400'>{formatSize(file.size)}</span><button type='button' onClick={() => downloadFile(file.id, file.fileName)} disabled={!member} className='shrink-0 text-[9px] font-semibold text-blue-700 disabled:opacity-50 dark:text-blue-300'>Download</button></div>)}</div> : null}</article>) : <div className='grid min-h-48 place-items-center text-[11px] text-gray-500 dark:text-gray-400'>No messages in this Lab yet.</div>}</div>{member && !archived ? <><input ref={fileRef} type='file' multiple hidden accept='.jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt' onChange={selectAttachments} /><div className='mt-2 flex flex-wrap gap-1.5'>{pendingFiles.map((file, index) => <span key={`${file.name}-${index}`} className='inline-flex max-w-full items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[9px] text-blue-800 dark:bg-blue-500/10 dark:text-blue-200'><span className='max-w-44 truncate'>{file.name}</span><button type='button' aria-label={`Remove ${file.name}`} onClick={() => setPendingFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X className='size-3' /></button></span>)}</div><form onSubmit={sendMessage} className='mt-2 flex items-end gap-2 border-t border-gray-100 pt-2 dark:border-white/10'><button type='button' aria-label='Attach files' title='Attach files' onClick={() => fileRef.current?.click()} disabled={!member || archived || pendingFiles.length >= 5} className={`${button} h-9 w-10 shrink-0 px-0`}><Paperclip className='size-4' /></button><textarea rows={2} maxLength={5000} className={`${field} resize-y`} value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder='Write a message…' /><button className={`${primary} h-9`} disabled={busy || (!messageText.trim() && !pendingFiles.length)} aria-label='Send message'><Send className='size-3.5' /></button></form></> : null}</div> : null}

              {activeTab === 'tasks' ? <div className='space-y-3'>{member && !archived ? <form onSubmit={createTask} className='grid gap-2 rounded-xl border border-gray-100 bg-gray-50 p-3 sm:grid-cols-2 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white sm:col-span-2'>Add a task</h3><input required className={field} maxLength={160} placeholder='Task title' value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} /><select className={field} value={taskForm.memberId} onChange={(event) => setTaskForm({ ...taskForm, memberId: event.target.value })}><option value=''>Unassigned</option>{(workspace.members || []).map((item) => <option key={item.id} value={item.id}>{item.person?.name}</option>)}</select><textarea className={field} rows={2} placeholder='Description' value={taskForm.description} onChange={(event) => setTaskForm({ ...taskForm, description: event.target.value })} /><input className={field} type='date' value={taskForm.dueAt} onChange={(event) => setTaskForm({ ...taskForm, dueAt: event.target.value })} /><button className={`${primary} sm:col-span-2`} disabled={busy}><Plus className='size-3.5' />Add task</button></form> : null}{!workspace.tasks?.length ? <Empty icon={ClipboardList} title='No tasks' /> : <ul className='space-y-2'>{workspace.tasks.map((task) => <li key={task.id} className='flex flex-wrap items-center gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><ClipboardList className='size-4 text-blue-600 dark:text-blue-300' /><div className='min-w-0 flex-1'><p className='text-[11px] font-semibold text-gray-900 dark:text-white'>{task.title}</p><p className='text-[9px] text-gray-500 dark:text-gray-400'>{task.assignedTo?.person?.name || 'Unassigned'}{task.dueAt ? ` · Due ${formatDate(task.dueAt)}` : ''}</p></div><select className={`${field} w-32`} aria-label={`Status for ${task.title}`} value={task.status} onChange={(event) => updateTask(task.id, event.target.value)} disabled={!member || archived}><option value='todo'>To do</option><option value='in_progress'>In progress</option><option value='done'>Done</option></select></li>)}</ul>}</div> : null}

              

              {activeTab === 'announcements' ? <div className='space-y-3'><p className='rounded-lg bg-amber-50 px-3 py-2 text-[10px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200' style={chipRadius}>Announcements are highlighted updates from Lab owners or admins, separate from everyday chat messages.</p>{member && !archived ? <form onSubmit={createAnnouncement} className='space-y-2 rounded-xl border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white'>Publish an announcement</h3><input required maxLength={160} className={field} placeholder='Title' value={announcementForm.title} onChange={(event) => setAnnouncementForm({ ...announcementForm, title: event.target.value })} /><textarea required rows={3} maxLength={4000} className={field} placeholder='Write an update…' value={announcementForm.body} onChange={(event) => setAnnouncementForm({ ...announcementForm, body: event.target.value })} /><button className={primary} disabled={busy}><Send className='size-3.5' />Publish</button></form> : null}{!workspace.announcements?.length ? <Empty icon={Bell} title='No announcements' /> : workspace.announcements.map((item) => <article key={item.id} className='border border-amber-100 bg-amber-50/60 p-3 dark:border-amber-400/15 dark:bg-amber-500/[0.06]' style={chipRadius}><div className='flex items-start justify-between gap-2'><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white'>{item.title}</h3><time className='text-[8px] text-gray-400'>{formatDate(item.createdAt)}</time></div><p className='mt-2 whitespace-pre-wrap text-[10px] text-gray-700 dark:text-gray-300'>{item.body}</p><p className='mt-1 text-[9px] text-gray-400'>Posted by {item.author?.name || 'Lab member'}</p></article>)}</div> : null}

              {activeTab === 'members' ? <div className='space-y-2'>{(workspace.members || []).map((item) => <div key={item.id} className='flex items-center gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><span className='grid size-8 shrink-0 place-items-center overflow-hidden bg-violet-50 text-[10px] font-bold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300' style={chipRadius}>{item.person?.photo ? <img src={item.person.photo} alt='' className='size-full object-cover' /> : (item.person?.name || '?').slice(0, 1).toUpperCase()}</span><div className='min-w-0 flex-1'><p className='truncate text-[11px] font-semibold text-gray-900 dark:text-white'>{item.person?.name || 'Lab member'}{item.principalKey === principalKey ? ' · You' : ''}</p><p className='text-[9px] text-gray-400'>{item.role === 'owner' ? 'Lab owner' : 'Member'} · Joined {formatDate(item.joinedAt)}</p></div>{item.role === 'owner' ? <span className='rounded-full bg-blue-50 px-2 py-1 text-[8px] font-semibold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'>Owner</span> : <button type='button' onClick={() => removeMember(item.id)} className='text-[9px] font-semibold text-rose-600 dark:text-rose-300'>Remove</button>}</div>)}</div> : null}

              {activeTab === 'activity' ? <div className='space-y-2'>{!workspace.recentActivity?.length ? <Empty icon={Activity} title='No recent activity' /> : workspace.recentActivity.map((item) => <article key={item.id} className='flex items-start gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><Activity className='mt-0.5 size-4 shrink-0 text-blue-600 dark:text-blue-300' /><div className='min-w-0 flex-1'><p className='text-[10px] text-gray-800 dark:text-gray-200'><span className='font-semibold'>{item.actor?.name || 'Lab activity'}</span> · {item.summary}</p><time className='mt-1 block text-[9px] text-gray-400'>{formatDate(item.createdAt)}</time></div></article>)}</div> : null}
            </div>
          </> : <div className='grid min-h-[22rem] flex-1 place-items-center text-[11px] text-gray-500 dark:text-gray-400'>Lab details could not be loaded.</div>}
        </section>
      </div>
    </section>
  )
}

const Empty = ({ icon: Icon, title }) => <div className='grid min-h-40 place-items-center rounded-xl bg-gray-50 px-4 py-7 text-center dark:bg-white/[0.03]' style={chipRadius}><div><Icon className='mx-auto size-5 text-blue-500' /><p className='mt-2 text-[11px] font-semibold text-gray-700 dark:text-gray-200'>{title}</p></div></div>
const CheckIcon = () => <span className='grid size-4 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'>✓</span>

export default CboLab
