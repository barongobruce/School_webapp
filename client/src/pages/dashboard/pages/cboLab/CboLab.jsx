import { useCallback, useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import {
  Activity, Archive, ArrowLeft, Bell, ClipboardList,
  Copy, FileText, FlaskConical, Link2, LoaderCircle, MessageCircle,
  Paperclip, Pin, Plus, Search, Send, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react'
import { api, getErrorMessage } from '../../../../lib/api'
import { getToken } from '../../../../lib/auth'
import { USER_ROLES } from '../../../../store/slices/uiSlice'

const cardRadius = { borderRadius: '1.6rem 0.45rem 1.6rem 0.45rem' }
const chipRadius = { borderRadius: '1.6rem 0.45rem 1.6rem 0.45rem' }
const surface = 'border border-gray-200/70 bg-white shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528]'
const field = 'form-field w-full rounded-[1.6rem_0.45rem_1.6rem_0.45rem] px-3 py-2 text-[12px] text-gray-800 dark:text-gray-100'
const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-[1.6rem_0.45rem_1.6rem_0.45rem] bg-blue-600 px-3 py-2 text-[12px] font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-400'
const softButton = 'inline-flex items-center justify-center gap-2 rounded-[1.6rem_0.45rem_1.6rem_0.45rem] border border-gray-200 bg-gray-50 px-3 py-2 text-[12px] font-semibold text-gray-700 transition hover:bg-gray-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-gray-200 dark:hover:bg-white/[0.08]'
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
  const [threadTarget, setThreadTarget] = useState(null)
  const [threadReplies, setThreadReplies] = useState([])
  const [loadingThread, setLoadingThread] = useState(false)
  const [mentionKeys, setMentionKeys] = useState([])
  const [mentionQuery, setMentionQuery] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [notificationUnread, setNotificationUnread] = useState(0)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [loadingNotifications, setLoadingNotifications] = useState(false)
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [taskForm, setTaskForm] = useState({ title: '', description: '', dueAt: '', memberId: '' })
  const [announcementForm, setAnnouncementForm] = useState({ title: '', body: '' })
  const fileInputRef = useRef(null)
  const [workspaceSearch, setWorkspaceSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [notice, setNotice] = useState('')
  const messageScrollRef = useRef(null)
  const messageInputRef = useRef(null)
  const optionsMenuRef = useRef(null)

  const loadLabs = useCallback(async () => {
    setLoadingLabs(true)
    try {
      const { data } = await api.get('/api/user/cbo-labs', { params: { search: labSearch.trim() } })
      setLabs(data.labs || [])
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

  const loadMentionNotifications = useCallback(async (labId) => {
    if (!labId) return
    setLoadingNotifications(true)
    try {
      const { data } = await api.get(`/api/user/cbo-labs/${labId}/notifications`)
      setNotifications(data.notifications || [])
      setNotificationUnread(data.unreadCount || 0)
    } catch (requestError) {
      setSearchError(getErrorMessage(requestError))
    } finally {
      setLoadingNotifications(false)
    }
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
    const closeOnOutsideClick = (event) => {
      const menu = optionsMenuRef.current
      if (menu?.open && !menu.contains(event.target)) menu.open = false
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && optionsMenuRef.current?.open) optionsMenuRef.current.open = false
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(loadLabs, 180)
    return () => window.clearTimeout(timer)
  }, [loadLabs])

  useEffect(() => {
    if (!selectedLabId) {
      return undefined
    }
    setThreadTarget(null)
    setThreadReplies([])
    setReplyTarget(null)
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
    if (!selectedLabId || workspace?.lab?.id !== selectedLabId || !workspace?.membership?.id) {
      setNotifications([])
      setNotificationUnread(0)
      return undefined
    }
    loadMentionNotifications(selectedLabId)
    return undefined
  }, [selectedLabId, workspace?.lab?.id, workspace?.membership?.id, loadMentionNotifications])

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
            if (event.type === 'mention_notification') await loadMentionNotifications(selectedLabId)
            if (['message', 'message_updated', 'message_pinned', 'message_unpinned', 'reaction'].includes(event.type) && event.message) {
      setMessages((current) => {
        const byId = new Map(current.map((item) => [item.id, item]))
        byId.set(event.message.id, event.message)
        return [...byId.values()].sort((left, right) => new Date(left.createdAt) - new Date(right.createdAt))
      })
      if (event.type === 'message' && threadTarget?.id === event.message.replyTo) {
        setThreadReplies((current) => current.some((item) => item.id === event.message.id) ? current : [...current, event.message])
      }
      if (threadTarget?.id === event.message.id) setThreadTarget(event.message)
            } else if (event.type === 'message_removed') {
              await loadMessages(selectedLabId)
            }
            if (!['message', 'message_updated', 'message_pinned', 'message_unpinned', 'reaction'].includes(event.type)) {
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
  }, [selectedLabId, workspace?.membership?.id, loadLabs, loadMessages, loadWorkspace, loadMentionNotifications, threadTarget?.id])

  useEffect(() => {
    if (!selectedLabId || workspaceSearch.trim().length < 2) {
      return undefined
    }
    let live = true
    const timer = window.setTimeout(async () => {
      setSearchLoading(true)
      setSearchError('')
      try {
        const { data } = await api.get(`/api/user/cbo-labs/${selectedLabId}/search`, { params: { q: workspaceSearch.trim() } })
        if (live) setSearchResults(data.results || [])
      } catch (requestError) {
        if (live) setSearchResults([])
        if (live) setSearchError(getErrorMessage(requestError))
      } finally {
        if (live) setSearchLoading(false)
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
    const parentMessageId = replyTarget?.id
    if (!content && !pendingFiles.length) return
    await runAction(async () => {
      const formData = new FormData()
      formData.append('content', content)
      if (replyTarget) formData.append('replyTo', replyTarget.id)
      mentionKeys.forEach((principalKey) => formData.append('mentions', principalKey))
      pendingFiles.forEach((file) => formData.append('materials', file))
      const { data } = await api.post(`/api/user/cbo-labs/${selectedLabId}/messages`, formData)
      setMessages((current) => current.some((item) => item.id === data.message.id) ? current : [...current, data.message])
      if (data.message.replyTo && threadTarget?.id === data.message.replyTo) setThreadReplies((current) => [...current.filter((item) => item.id !== data.message.id), data.message])
      setMessageText('')
      setPendingFiles([])
      setMentionKeys([])
      setMentionQuery(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setReplyTarget(null)
      await loadLabs()
      if (parentMessageId) await openThread(parentMessageId)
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

  const openThread = async (messageId) => {
    setLoadingThread(true)
    setError('')
    try {
      const { data } = await api.get(`/api/user/cbo-labs/${selectedLabId}/messages/${messageId}/thread`)
      const { parent, replies: items } = data.thread
      setThreadTarget(parent)
      setThreadReplies(items || [])
      setMessages((current) => {
        const byId = new Map(current.map((message) => [message.id, message]))
        byId.set(parent.id, parent)
        ;(items || []).forEach((message) => byId.set(message.id, message))
        return [...byId.values()].sort((left, right) => new Date(left.createdAt) - new Date(right.createdAt))
      })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoadingThread(false)
    }
  }

  const selectMention = (member) => {
    const input = messageInputRef.current
    const caret = input?.selectionStart ?? messageText.length
    const before = messageText.slice(0, caret)
    const mentionStart = before.search(/@[\p{L}\p{N}._-]*$/u)
    const insert = `@${member.person?.name || 'Lab member'} `
    const nextText = mentionStart >= 0
      ? `${before.slice(0, mentionStart)}${insert}${messageText.slice(caret)}`
      : `${messageText}${insert}`
    setMessageText(nextText)
    setMentionKeys((current) => current.includes(member.principalKey) ? current : [...current, member.principalKey])
    setMentionQuery(null)
    window.requestAnimationFrame(() => {
      input?.focus()
      const position = mentionStart >= 0 ? mentionStart + insert.length : nextText.length
      input?.setSelectionRange(position, position)
    })
  }

  const reactToMessage = async (messageId, emoji) => {
    try {
      const { data } = await api.post(`/api/user/cbo-labs/${selectedLabId}/messages/${messageId}/reactions`, { emoji })
      setMessages((current) => current.map((item) => item.id === messageId ? data.message : item))
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  const togglePin = async (messageId) => {
    try {
      const { data } = await api.post(`/api/user/cbo-labs/${selectedLabId}/messages/${messageId}/pin`)
      setMessages((current) => current.map((item) => item.id === messageId ? data.message : item))
      if (threadTarget?.id === messageId) setThreadTarget(data.message)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  const convertMessageToTask = async (messageId) => {
    await runAction(async () => {
      await api.post(`/api/user/cbo-labs/${selectedLabId}/messages/${messageId}/task`)
      await loadWorkspace(selectedLabId)
      setActiveTab('tasks')
    }, 'Message converted to a Lab task.')
  }

  const openMention = async (notification) => {
    setNotificationsOpen(false)
    try {
      await api.patch(`/api/user/cbo-labs/${selectedLabId}/notifications/${notification.id}/read`)
      await loadMentionNotifications(selectedLabId)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
    setActiveTab('messages')
    if (notification.messageId) await openThread(notification.messageId)
  }

  const mentionSuggestions = mentionQuery === null ? [] : (workspace?.members || [])
    .filter((member) => member.principalKey !== principalKey && (member.person?.name || '').toLowerCase().includes(mentionQuery.toLowerCase()))
    .slice(0, 6)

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

  const selectSearchResult = async (result) => {
    setActiveTab(result.type === 'message' || result.type === 'file' ? 'messages' : result.type === 'task' ? 'tasks' : 'announcements')
    setWorkspaceSearch('')
    setSearchResults([])
    if (result.type === 'message') await openThread(result.id)
  }

  useEffect(() => {
    if (messageScrollRef.current) messageScrollRef.current.scrollTop = messageScrollRef.current.scrollHeight
  }, [messages.length, selectedLabId])

  const activeLab = workspace?.lab
  const canManage = Boolean(workspace?.canManage)
  const isOwner = workspace?.membership?.role === 'owner'
  const isArchived = activeLab?.status === 'archived'
  const backToLabs = () => {
    setSelectedLabId('')
    setThreadTarget(null)
    setThreadReplies([])
    setReplyTarget(null)
    setWorkspaceSearch('')
    setSearchResults([])
    setNotificationsOpen(false)
  }

  return (
    <section className={`flex min-h-0 flex-1 flex-col gap-3 px-3 py-3 sm:px-4 ${selectedLabId ? 'overflow-hidden' : 'overflow-y-auto'}`}>
      {!selectedLabId ? <header className={`${surface} flex flex-wrap items-center justify-between gap-2 p-3 sm:gap-3 sm:p-4 sm:px-5 sm:py-4`} style={cardRadius}>
        <div>
          <div className='flex items-center gap-2'>
            <span className='grid size-9 place-items-center bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300' style={chipRadius}><FlaskConical className='size-4' /></span>
            <h1 className='text-[20px] font-semibold tracking-tight text-gray-900 dark:text-white'>CBO-Lab</h1>
          </div>
          <p className='mt-1 hidden text-[12px] text-gray-500 dark:text-gray-400 sm:block'>Collaborate on projects, share updates, and keep Lab work together.</p>
        </div>
        <div className='hidden flex-wrap items-center gap-2 sm:flex'>
          {isTeacher ? <button type='button' className={primaryButton} onClick={() => setCreateOpen((open) => !open)}><Plus className='size-3.5' /> Create a Lab</button> : null}
          <form onSubmit={submitJoin} className='flex items-center gap-1.5'>
            <input className={`${field} w-36 uppercase sm:w-44`} value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder='Joining code' aria-label='Lab joining code' maxLength={32} />
            <button type='submit' className={softButton} disabled={busy || !joinCode.trim()}><Link2 className='size-3.5' /> Join</button>
          </form>
        </div>
        <details className='relative w-full sm:hidden'>
          <summary className={`${softButton} flex w-full cursor-pointer list-none justify-center`}>{isTeacher ? <><Plus className='size-3.5' /> Create or join a Lab</> : <><Link2 className='size-3.5' /> Join a Lab</>}</summary>
          <div className='mt-2 flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-2 dark:border-white/10 dark:bg-[#0c1528]'>
            {isTeacher ? <button type='button' className={primaryButton} onClick={() => setCreateOpen((open) => !open)}><Plus className='size-3.5' /> Create a Lab</button> : null}
            <form onSubmit={submitJoin} className='flex min-w-0 items-center gap-1.5'>
              <input className={`${field} min-w-0 flex-1 uppercase`} value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder='Joining code' aria-label='Lab joining code' maxLength={32} />
              <button type='submit' className={softButton} disabled={busy || !joinCode.trim()}><Link2 className='size-3.5' /> Join</button>
            </form>
          </div>
        </details>
      </header> : null}

      {!selectedLabId && generatedCode ? (
        <aside className={`${surface} flex flex-wrap items-center justify-between gap-3 border-blue-200 bg-blue-50/60 p-3 dark:border-blue-400/20 dark:bg-blue-500/10`} style={cardRadius}>
          <div><p className='text-[12px] font-semibold text-gray-900 dark:text-white'>New joining code</p><p className='mt-1 font-mono text-[16px] font-bold tracking-[0.16em] text-blue-700 dark:text-blue-300'>{generatedCode}</p><p className='mt-1 text-[10px] text-gray-500 dark:text-gray-400'>Copy and share securely. This code expires after 30 days.</p></div>
          <button type='button' onClick={() => copyInviteCode()} className={softButton}><Copy className='size-3.5' /> Copy code</button>
        </aside>
      ) : null}

      {!selectedLabId && createOpen && isTeacher ? (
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

      <div className='flex min-h-0 flex-1 flex-col'>
        {!selectedLabId ? <aside className={`${surface} flex min-h-0 flex-1 flex-col gap-2 p-3 sm:gap-3 sm:p-4`} style={cardRadius}>
          <div className='flex items-center justify-between gap-2'><div><h2 className='text-[14px] font-semibold text-gray-900 dark:text-white'>Your Labs</h2><p className='mt-0.5 text-[10px] text-gray-500 dark:text-gray-400'>Joined workspaces and unread activity.</p></div><span className='rounded-full bg-gray-100 px-2 py-1 text-[10px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300'>{labs.length}</span></div>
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
        </aside> : null}

        {selectedLabId ? <section className={`${surface} flex min-h-0 flex-1 flex-col p-3 sm:p-4`} style={cardRadius}>
          {!selectedLabId ? (
            <div className='grid min-h-[24rem] flex-1 place-items-center text-center'><div><FlaskConical className='mx-auto size-8 text-blue-500' /><h2 className='mt-3 text-[14px] font-semibold text-gray-900 dark:text-white'>Choose a Lab to start</h2><p className='mt-1 max-w-sm text-[11px] text-gray-500 dark:text-gray-400'>Open a workspace from the list, or enter a joining code above.</p></div></div>
          ) : loadingWorkspace || workspace?.lab?.id !== selectedLabId ? (
            <div className='grid min-h-[24rem] flex-1 place-items-center text-[12px] text-gray-500 dark:text-gray-400'><LoaderCircle className='mr-2 inline size-4 animate-spin' /> Loading Lab…</div>
          ) : activeLab ? (
            <>
              <header className='flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2 sm:items-start sm:gap-3 sm:pb-3 dark:border-white/10'>
                <div className='min-w-0 flex-1'><div className='flex flex-wrap items-center gap-2'><h2 className='truncate text-[16px] font-semibold text-gray-900 dark:text-white'>{activeLab.name}</h2><span className='rounded-full bg-blue-50 px-2 py-1 text-[9px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'>{activeLab.purpose}</span>{isArchived ? <span className='rounded-full bg-amber-50 px-2 py-1 text-[9px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'>Archived</span> : null}</div><p className='mt-1 hidden max-w-2xl text-[10px] text-gray-500 dark:text-gray-400 sm:block'>{activeLab.description || 'A collaborative workspace for this group.'} · Owner: {activeLab.owner?.name || 'Teacher'} · {workspace.members?.length || 0} members</p></div>
                <button type='button' className={softButton} onClick={backToLabs} aria-label='Back to Labs'><ArrowLeft className='size-3.5' /><span className='hidden sm:inline'>Back</span></button>
                <details ref={optionsMenuRef} className='relative'>
                  <summary className={`${softButton} cursor-pointer list-none`}>Options</summary>
                  <div className='absolute right-0 z-30 mt-2 flex max-h-[70dvh] min-w-52 flex-col gap-1.5 overflow-y-auto border border-gray-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-[#0c1528]' style={cardRadius}>
                    <label className='relative block'><Search className='pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-gray-400' /><input className={`${field} pl-9`} value={workspaceSearch} onChange={(event) => setWorkspaceSearch(event.target.value)} placeholder='Search this Lab' aria-label='Search this Lab' /></label>
                    {workspace.membership && !isArchived ? <button type='button' className={softButton} onClick={copyCurrentInviteCode} disabled={busy}><Copy className='size-3.5' /> Copy joining code</button> : null}
                    {isOwner ? <button type='button' className={softButton} onClick={rotateCode} disabled={busy}><Link2 className='size-3.5' /> New code</button> : null}
                    {isOwner ? <button type='button' className={softButton} onClick={revokeCode} disabled={busy}><ShieldCheck className='size-3.5' /> Revoke code</button> : null}
                    {canManage ? <button type='button' className={softButton} onClick={toggleArchive} disabled={busy}><Archive className='size-3.5' /> {isArchived ? 'Restore' : 'Archive'}</button> : null}
                    {workspace.membership && !isOwner ? <button type='button' className={`${softButton} text-rose-600 dark:text-rose-300`} onClick={leaveLab} disabled={busy}>Leave Lab</button> : null}
                    {tabs.map(({ id, label, icon: Icon }) => <button key={id} type='button' onClick={() => { setActiveTab(id); setNotificationsOpen(false) }} aria-pressed={activeTab === id} className={`inline-flex items-center gap-2 rounded-[1.6rem_0.45rem_1.6rem_0.45rem] px-3 py-2 text-left text-[12px] font-semibold ${activeTab === id ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[0.08]'}`}><Icon className='size-3.5' />{label}</button>)}
                    {workspace.membership ? <button type='button' onClick={() => setNotificationsOpen((open) => !open)} aria-expanded={notificationsOpen} className={`${softButton} justify-start`}><Bell className='size-3.5' /> Mentions{notificationUnread ? <span className='rounded-full bg-rose-500 px-1.5 text-[9px] text-white'>{notificationUnread > 99 ? '99+' : notificationUnread}</span> : null}</button> : null}
                    {workspace.membership && notificationsOpen ? <div className='max-h-56 overflow-y-auto border-t border-gray-100 pt-2 dark:border-white/10' role='region' aria-label='Mention notifications'>{loadingNotifications ? <p className='p-2 text-[10px] text-gray-500' role='status'>Loading mentions…</p> : !notifications.length ? <p className='p-2 text-[10px] text-gray-500'>No mentions yet.</p> : notifications.map((notification) => <button key={notification.id} type='button' onClick={() => openMention(notification)} className='block w-full border-b border-gray-100 px-2 py-2 text-left last:border-0 hover:bg-blue-50 dark:border-white/10 dark:hover:bg-white/5'><span className='block text-[10px] font-semibold text-gray-800 dark:text-gray-100'>{notification.actor?.name || 'A Lab member'} mentioned you</span><span className='mt-0.5 block line-clamp-2 text-[9px] text-gray-500'>{notification.message?.content || 'Open the message thread'}</span><time className='mt-1 block text-[8px] text-gray-400'>{formatDate(notification.createdAt)}</time></button>)}</div> : null}
                  </div>
                </details>
              </header>
              {canManage && generatedCode ? <div className='mt-2 flex items-center justify-between rounded-xl bg-blue-50 px-3 py-2 dark:bg-blue-500/10' style={chipRadius}><span className='font-mono text-[11px] font-bold tracking-[0.12em] text-blue-700 dark:text-blue-300'>{generatedCode}</span><button type='button' onClick={() => copyInviteCode()} className='text-[10px] font-semibold text-blue-700 dark:text-blue-300'><Copy className='mr-1 inline size-3' />Copy</button></div> : null}
              {workspaceSearch.trim().length >= 2 && (searchLoading || searchError || !searchResults.length) ? <p className='mt-1 text-[9px] text-gray-500' role={searchError ? 'alert' : 'status'}>{searchLoading ? 'Searching this Lab…' : searchError || 'No matching messages or Lab items found.'}</p> : null}
              {workspaceSearch.trim().length >= 2 && searchResults.length ? <div className='mt-2 max-h-36 overflow-y-auto rounded-xl border border-gray-100 bg-gray-50 p-2 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><p className='px-1 pb-1 text-[9px] font-semibold uppercase tracking-wide text-gray-400'>Search results</p>{searchResults.map((result) => <button key={`${result.type}-${result.id}`} type='button' onClick={() => selectSearchResult(result)} className='block w-full rounded-lg px-2 py-1.5 text-left hover:bg-white dark:hover:bg-white/5'><span className='mr-2 rounded bg-blue-50 px-1.5 py-0.5 text-[8px] font-semibold uppercase text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'>{result.type}</span><span className='text-[10px] font-semibold text-gray-800 dark:text-gray-200'>{result.title}</span><span className='ml-2 text-[9px] text-gray-500'>{result.snippet?.slice(0, 90)}</span></button>)}</div> : null}

              <div className='flex min-h-0 flex-1 flex-col overflow-y-auto pt-3'>
                {activeTab === 'messages' ? (
                  <div className='flex min-h-0 flex-1 flex-col'>
                    {hasOlderMessages ? <button type='button' onClick={loadOlderMessages} className='mx-auto mb-2 text-[10px] font-semibold text-blue-700 dark:text-blue-300' disabled={busy}>Load older messages</button> : null}
                    <div ref={messageScrollRef} className='min-h-0 flex-1 space-y-2 overflow-y-auto pr-1'>
                      {!messages.length ? <div className='grid min-h-48 place-items-center text-center text-[11px] text-gray-500 dark:text-gray-400'>No messages yet. Start the conversation.</div> : messages.map((message) => {
                        const own = message.authorKey === principalKey
                        const reactionCounts = (message.reactions || []).reduce((acc, reaction) => { acc[reaction.emoji] = (acc[reaction.emoji] || 0) + 1; return acc }, {})
                        return <article key={message.id} data-message-id={message.id} className={`max-w-[94%] border px-3 py-2.5 ${own ? 'ml-auto border-blue-100 bg-blue-50/70 dark:border-blue-400/20 dark:bg-blue-500/10' : 'border-gray-100 bg-gray-50 dark:border-white/10 dark:bg-white/[0.03]'}`} style={chipRadius}>
                          <div className='flex items-center justify-between gap-3'><p className='truncate text-[10px] font-semibold text-gray-800 dark:text-gray-200'>{message.author?.name || 'Lab member'}{own ? ' · You' : ''}</p><time className='shrink-0 text-[8px] text-gray-400'>{formatDate(message.createdAt)}</time></div>
                          {message.isPinned ? <p className='mt-1 inline-flex items-center gap-1 text-[8px] font-semibold text-amber-700 dark:text-amber-300'><Pin className='size-3' /> Pinned in this Lab</p> : null}
                          <p className='mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-gray-700 dark:text-gray-200'>{message.content}</p>{message.attachments?.length ? <div className='mt-2 space-y-1.5'>{message.attachments.map((file) => <div key={file.id} className='flex items-center gap-2 rounded-lg border border-gray-200/70 bg-white/70 px-2.5 py-1.5 dark:border-white/10 dark:bg-white/[0.04]' style={chipRadius}><FileText className='size-3.5 shrink-0 text-blue-600 dark:text-blue-300' /><span className='min-w-0 flex-1 truncate text-[9px] text-gray-700 dark:text-gray-200'>{file.fileName}</span><span className='shrink-0 text-[8px] text-gray-400'>{formatSize(file.size)}</span><button type='button' onClick={() => downloadFile(file.id, file.fileName)} className='shrink-0 text-[9px] font-semibold text-blue-700 dark:text-blue-300'>Download</button></div>)}</div> : null}
                          {message.replyTo ? <p className='mt-1 text-[8px] text-gray-400'>Reply to an earlier message</p> : null}
                          <div className='mt-2 flex flex-wrap items-center gap-1.5'>
                            {Object.entries(reactionCounts).map(([emoji, count]) => <button key={emoji} type='button' onClick={() => reactToMessage(message.id, emoji)} className='rounded-full border border-gray-200 bg-white px-2 py-0.5 text-[9px] dark:border-white/10 dark:bg-white/5'>{emoji} {count}</button>)}
                            <button type='button' onClick={() => { const root = message.replyTo ? messages.find((item) => item.id === message.replyTo) : message; setReplyTarget(root || message); void openThread(message.id); messageInputRef.current?.focus() }} className='text-[9px] text-gray-400 hover:text-blue-600' aria-label={`Open thread for message from ${message.author?.name || 'Lab member'}`}>Thread ({message.replyCount || 0})</button>
                            {!message.deleted && workspace.membership ? <button type='button' onClick={() => togglePin(message.id)} disabled={isArchived} aria-pressed={Boolean(message.isPinned)} className={`inline-flex items-center gap-1 text-[9px] ${message.isPinned ? 'text-amber-700 dark:text-amber-300' : 'text-gray-400 hover:text-amber-600'}`}><Pin className='size-3' />{message.isPinned ? 'Unpin' : 'Pin'}</button> : null}
                            {!message.deleted && canManage && message.content?.trim() ? <button type='button' onClick={() => convertMessageToTask(message.id)} disabled={busy || workspace.tasks?.some((task) => task.sourceMessageId === message.id)} className='text-[9px] text-gray-400 hover:text-blue-600 disabled:opacity-50'>{workspace.tasks?.some((task) => task.sourceMessageId === message.id) ? 'Task created' : 'Make task'}</button> : null}
                            {!message.deleted && (own || canManage) ? <button type='button' onClick={() => deleteMessage(message.id)} className='text-[9px] text-gray-400 hover:text-rose-600'>Remove</button> : null}
                            {!message.deleted ? allowedReactions.map((emoji) => <button key={emoji} type='button' onClick={() => reactToMessage(message.id, emoji)} aria-label={`React ${emoji}`} className='text-[10px] opacity-60 hover:opacity-100'>{emoji}</button>) : null}
                          </div>
                        </article>
                      })}
                    </div>
                    {threadTarget ? <section className='mt-2 max-h-64 overflow-y-auto border border-blue-100 bg-blue-50/50 p-3 dark:border-blue-400/20 dark:bg-blue-500/[0.06]' style={chipRadius} aria-label='Message thread'>
                      <div className='flex items-center justify-between gap-2'><h3 className='text-[10px] font-semibold text-gray-900 dark:text-white'>Thread · {threadTarget.replyCount || threadReplies.length} {threadReplies.length === 1 ? 'reply' : 'replies'}</h3><button type='button' onClick={() => { setThreadTarget(null); setThreadReplies([]) }} aria-label='Close thread' className='rounded p-1 text-gray-500 hover:bg-white dark:hover:bg-white/10'><X className='size-3.5' /></button></div>
                      {loadingThread ? <p role='status' className='py-3 text-[9px] text-gray-500'><LoaderCircle className='mr-1 inline size-3 animate-spin' />Loading thread…</p> : <>
                        <article className='mt-2 border border-blue-100 bg-white/80 p-2 dark:border-white/10 dark:bg-white/[0.04]' style={chipRadius}><p className='text-[9px] font-semibold text-gray-800 dark:text-gray-100'>{threadTarget.author?.name || 'Lab member'} · original message</p><p className='mt-1 whitespace-pre-wrap break-words text-[10px] text-gray-700 dark:text-gray-200'>{threadTarget.content}</p></article>
                        {!threadReplies.length ? <p className='py-3 text-center text-[9px] text-gray-500'>No replies yet. Start this thread below.</p> : threadReplies.map((reply) => <article key={reply.id} className='ml-3 mt-2 border border-gray-100 bg-white/70 p-2 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><div className='flex justify-between gap-2'><p className='text-[9px] font-semibold text-gray-800 dark:text-gray-100'>{reply.author?.name || 'Lab member'}</p><time className='text-[8px] text-gray-400'>{formatDate(reply.createdAt)}</time></div><p className='mt-1 whitespace-pre-wrap break-words text-[10px] text-gray-700 dark:text-gray-200'>{reply.content}</p></article>)}
                      </>}
                      {!isArchived && workspace.membership ? <button type='button' onClick={() => { setReplyTarget(threadTarget); messageInputRef.current?.focus() }} className='mt-2 text-[9px] font-semibold text-blue-700 dark:text-blue-300'>Reply in thread</button> : null}
                    </section> : null}
                    {replyTarget ? <div className='mt-2 flex items-center justify-between rounded-lg bg-blue-50 px-3 py-1.5 text-[9px] text-blue-700 dark:bg-blue-500/10 dark:text-blue-300' style={chipRadius}>Replying to {replyTarget.author?.name}<button type='button' aria-label='Cancel reply' onClick={() => setReplyTarget(null)}><X className='size-3' /></button></div> : null}
                    {pendingFiles.length ? <div className='mt-2 flex flex-wrap gap-1.5'>{pendingFiles.map((file, index) => <span key={`${file.name}-${index}`} className='inline-flex max-w-full items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[9px] text-blue-800 dark:bg-blue-500/10 dark:text-blue-200'><span className='max-w-44 truncate'>{file.name}</span><button type='button' aria-label={`Remove ${file.name}`} onClick={() => setPendingFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X className='size-3' /></button></span>)}</div> : null}
                    <input ref={fileInputRef} type='file' multiple hidden accept='.jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt' onChange={selectAttachments} />
                    <form onSubmit={sendMessage} className='mt-2 flex items-stretch gap-2 border-t border-gray-100 pt-2 dark:border-white/10'>
                      <button type='button' aria-label='Attach files' title='Attach files' onClick={() => fileInputRef.current?.click()} disabled={isArchived || !workspace.membership || pendingFiles.length >= 5} className={`${softButton} min-h-11 w-10 shrink-0 self-stretch px-0`}><Paperclip className='size-4' /></button>
                      <div className='relative min-w-0 flex-1'>
                        {mentionSuggestions.length ? <div className='absolute bottom-full left-0 z-20 mb-1 max-h-40 w-full overflow-y-auto border border-gray-200 bg-white p-1 shadow-lg dark:border-white/10 dark:bg-[#0c1528]' style={chipRadius} role='listbox' aria-label='Lab members to mention'>{mentionSuggestions.map((member) => <button key={member.id} type='button' role='option' aria-selected='false' onMouseDown={(event) => event.preventDefault()} onClick={() => selectMention(member)} className='block w-full rounded-lg px-2 py-1.5 text-left text-[10px] text-gray-800 hover:bg-blue-50 dark:text-gray-100 dark:hover:bg-white/5'>{member.person?.name || 'Lab member'} <span className='text-gray-400'>· {member.role === 'owner' ? 'Lab owner' : 'Member'}</span></button>)}</div> : null}
                        <textarea ref={messageInputRef} rows={2} maxLength={5000} className={`${field} min-h-11 h-full resize-none`} value={messageText} onChange={(event) => {
                          const value = event.target.value
                          const before = value.slice(0, event.target.selectionStart)
                          const match = before.match(/@([\p{L}\p{N}._-]*)$/u)
                          setMessageText(value)
                          setMentionKeys((current) => current.filter((key) => {
                            const selected = (workspace?.members || []).find((member) => member.principalKey === key)
                            const name = selected?.person?.name
                            return Boolean(name && value.toLocaleLowerCase().includes(`@${name.toLocaleLowerCase()}`))
                          }))
                          setMentionQuery(match ? match[1] : null)
                        }} placeholder={isArchived ? 'This Lab is archived and read-only.' : 'Write a message… Use @ to mention a Lab member'} disabled={isArchived || !workspace.membership} aria-label='Write a message' aria-autocomplete='list' aria-expanded={mentionSuggestions.length > 0} />
                      </div>
                      <button type='submit' aria-label='Send message' className={`${primaryButton} min-h-11 self-stretch px-3`} disabled={busy || (!messageText.trim() && !pendingFiles.length) || isArchived || !workspace.membership}><Send className='size-3.5' /></button>
                    </form>
                  </div>
                ) : null}

                {activeTab === 'tasks' ? <div className='space-y-3'>
                  {canManage && !isArchived ? <form onSubmit={createTask} className='grid gap-2 rounded-xl border border-gray-100 bg-gray-50 p-3 sm:grid-cols-2 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white sm:col-span-2'>Add a task</h3><input required maxLength={160} className={field} placeholder='Task title' value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} /><select className={field} value={taskForm.memberId} onChange={(event) => setTaskForm({ ...taskForm, memberId: event.target.value })}><option value=''>Unassigned</option>{(workspace.members || []).map((member) => <option key={member.id} value={member.id}>{member.person?.name}</option>)}</select><textarea rows={2} className={field} placeholder='Description (optional)' value={taskForm.description} onChange={(event) => setTaskForm({ ...taskForm, description: event.target.value })} /><input type='date' className={field} value={taskForm.dueAt} onChange={(event) => setTaskForm({ ...taskForm, dueAt: event.target.value })} /><button className={`${primaryButton} sm:col-span-2`} disabled={busy}><Plus className='size-3.5' />Add task</button></form> : null}
                  {!workspace.tasks?.length ? <EmptyState icon={ClipboardList} title='No tasks yet' detail='Tasks set by the Lab owner will appear here.' /> : <ul className='space-y-2'>{workspace.tasks.map((task) => <li key={task.id} className='flex flex-wrap items-center gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><span className='grid size-8 shrink-0 place-items-center bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300' style={chipRadius}><ClipboardList className='size-3.5' /></span><div className='min-w-0 flex-1'><p className='text-[11px] font-semibold text-gray-900 dark:text-white'>{task.title}</p>{task.description ? <p className='mt-0.5 text-[10px] text-gray-600 dark:text-gray-400'>{task.description}</p> : null}{task.sourceMessageId ? <button type='button' onClick={() => { setActiveTab('messages'); void openThread(task.sourceMessageId) }} className='mt-1 text-[9px] font-semibold text-blue-700 hover:underline dark:text-blue-300'>View source message</button> : null}<p className='mt-1 text-[9px] text-gray-400'>{task.assignedTo?.person?.name ? `Assigned to ${task.assignedTo.person.name}` : 'Unassigned'}{task.dueAt ? ` · Due ${formatDate(task.dueAt, { month: 'short', day: 'numeric' })}` : ''}</p></div><select aria-label={`Status for ${task.title}`} className={`${field} w-32`} value={task.status} onChange={(event) => changeTaskStatus(task.id, event.target.value)} disabled={isArchived || (!canManage && task.assignedTo?.id !== workspace.membership?.id)}><option value='todo'>To do</option><option value='in_progress'>In progress</option><option value='done'>Done</option></select></li>)}</ul>}
                </div> : null}

                {activeTab === 'announcements' ? <div className='space-y-3'><p className='rounded-lg bg-amber-50 px-3 py-2 text-[10px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200' style={chipRadius}>Announcements are important updates from the Lab owner, shown separately from everyday chat messages.</p>
                  {canManage && !isArchived ? <form onSubmit={createAnnouncement} className='space-y-2 rounded-xl border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white'>Publish an announcement</h3><input required maxLength={160} className={field} placeholder='Announcement title' value={announcementForm.title} onChange={(event) => setAnnouncementForm({ ...announcementForm, title: event.target.value })} /><textarea required rows={3} maxLength={4000} className={field} placeholder='Write an update for members…' value={announcementForm.body} onChange={(event) => setAnnouncementForm({ ...announcementForm, body: event.target.value })} /><button className={primaryButton} disabled={busy}><Send className='size-3.5' />Publish</button></form> : null}
                  {!workspace.announcements?.length ? <EmptyState icon={Bell} title='No announcements' detail='Important Lab updates will be posted here.' /> : <ul className='space-y-2'>{workspace.announcements.map((announcement) => <li key={announcement.id} className='border border-amber-100 bg-amber-50/60 p-3 dark:border-amber-400/15 dark:bg-amber-500/[0.06]' style={chipRadius}><div className='flex items-start justify-between gap-2'><h3 className='text-[11px] font-semibold text-gray-900 dark:text-white'>{announcement.title}</h3><time className='shrink-0 text-[8px] text-gray-400'>{formatDate(announcement.createdAt)}</time></div><p className='mt-2 whitespace-pre-wrap text-[10px] leading-relaxed text-gray-700 dark:text-gray-300'>{announcement.body}</p><p className='mt-2 text-[9px] text-gray-400'>Posted by {announcement.author?.name || 'Lab owner'}</p></li>)}</ul>}
                </div> : null}

                {activeTab === 'members' ? <div className='space-y-2'>{(workspace.members || []).map((member) => <div key={member.id} className='flex items-center gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><span className='grid size-8 shrink-0 place-items-center overflow-hidden bg-violet-50 text-[10px] font-bold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300' style={chipRadius}>{member.person?.photo ? <img src={member.person.photo} alt='' className='size-full object-cover' /> : (member.person?.name || '?').slice(0, 1).toUpperCase()}</span><div className='min-w-0 flex-1'><p className='truncate text-[11px] font-semibold text-gray-900 dark:text-white'>{member.person?.name || 'Lab member'}{member.principalKey === principalKey ? ' · You' : ''}</p><p className='text-[9px] text-gray-400'>{member.role === 'owner' ? 'Lab owner' : 'Member'} · Joined {formatDate(member.joinedAt, { month: 'short', day: 'numeric', year: 'numeric' })}</p></div>{member.role === 'owner' ? <span className='rounded-full bg-blue-50 px-2 py-1 text-[8px] font-semibold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'>Owner</span> : null}{isOwner && member.role !== 'owner' ? <button type='button' onClick={() => removeMember(member.id)} className='text-[9px] font-semibold text-rose-600 dark:text-rose-300'>Remove</button> : null}</div>)}</div> : null}

                {activeTab === 'activity' ? <div className='space-y-2'>{!workspace.recentActivity?.length ? <EmptyState icon={Activity} title='No recent activity' detail='New messages, tasks, shared files, and announcements will show up here.' /> : workspace.recentActivity.map((item) => <article key={item.id} className='flex items-start gap-3 border border-gray-100 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}><span className='mt-0.5 grid size-7 shrink-0 place-items-center bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300' style={chipRadius}><Activity className='size-3.5' /></span><div className='min-w-0 flex-1'><p className='text-[10px] text-gray-800 dark:text-gray-200'><span className='font-semibold'>{item.actor?.name || 'Lab activity'}</span> · {item.summary}</p><time className='mt-1 block text-[9px] text-gray-400'>{formatDate(item.createdAt)}</time></div></article>)}</div> : null}
              </div>
              {!workspace.membership ? <div className='mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-800 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200' style={chipRadius}>Administrator oversight view. Join with the Lab code to participate in live collaboration.</div> : null}
            </>
          ) : <div className='grid min-h-[22rem] flex-1 place-items-center text-center text-[11px] text-gray-500 dark:text-gray-400'>This Lab is not available to your account.</div>}
        </section> : null}
      </div>
    </section>
  )
}

const EmptyState = ({ icon: Icon, title, detail }) => <div className='grid min-h-44 place-items-center rounded-xl bg-gray-50 px-4 py-8 text-center dark:bg-white/[0.03]' style={chipRadius}><div><Icon className='mx-auto size-5 text-blue-500' /><h3 className='mt-2 text-[11px] font-semibold text-gray-800 dark:text-gray-200'>{title}</h3><p className='mt-1 text-[10px] text-gray-500 dark:text-gray-400'>{detail}</p></div></div>

export default CboLab
