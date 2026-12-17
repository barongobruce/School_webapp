import { useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import { Bot, Check, FileText, LoaderCircle, Mic, Paperclip, Send, UserRound, X } from 'lucide-react'

import { api, getErrorMessage } from '../../../../lib/api'
import AiLearningTools from './AiLearningTools'
import AiLessonPlan from './AiLessonPlan'
import AiTutorPreferences from './AiTutorPreferences'

const tutorTools = [
  { id: 'chat', label: 'Chat', shortLabel: 'Chat' },
  { id: 'quiz', label: 'Practice Quiz', shortLabel: 'Quiz' },
  { id: 'lesson', label: 'Strand', shortLabel: 'Strand' },
  { id: 'flashcards', label: 'Flashcards', shortLabel: 'Cards' },
  { id: 'study-plan', label: 'Study Plan', shortLabel: 'Plan' },
  { id: 'lesson-plan', label: 'Lesson Plan', shortLabel: 'Lesson' },
  { id: 'preferences', label: 'Preferences', shortLabel: 'Prefs' },
]

const AiTutor = () => {
  const userRole = useSelector((state) => state.user.user?.role)
  const visibleTools = tutorTools.filter((tool) => tool.id !== 'lesson-plan' || userRole === 'teacher')
  const [messages, setMessages] = useState([])
  const [activeTool, setActiveTool] = useState('chat')
  const [question, setQuestion] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [language, setLanguage] = useState('English')
  const [isSending, setIsSending] = useState(false)
  const [isLoadingHistory, setIsLoadingHistory] = useState(true)
  const [isLoadingPreferences, setIsLoadingPreferences] = useState(true)
  const [error, setError] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [speechSupported] = useState(() => typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition))
  const bottomRef = useRef(null)
  const fileInputRef = useRef(null)
  const recognitionRef = useRef(null)
  const speechBaseTextRef = useRef('')
  const questionDraftRef = useRef('')
  const keepListeningRef = useRef(false)

  useEffect(() => {
    return () => {
      keepListeningRef.current = false
      recognitionRef.current?.stop()
    }
  }, [])


  useEffect(() => {
    let isMounted = true

    api.get('/api/user/ai/preferences')
      .then(({ data }) => {
        if (isMounted && data.preferences?.language) setLanguage(data.preferences.language)
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setIsLoadingPreferences(false)
      })

    const loadHistory = async () => {
      try {
        const { data } = await api.get('/api/user/ai/chat')
        if (isMounted) setMessages(data.messages || [])
      } catch (requestError) {
        if (isMounted) setError(getErrorMessage(requestError))
      } finally {
        if (isMounted) setIsLoadingHistory(false)
      }
    }

    loadHistory()
    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, isSending])

  const startVoiceRecognition = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      keepListeningRef.current = false
      setIsListening(false)
      setError('Voice typing is not supported in this browser. Try a supported browser or type your question.')
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = language === 'Kiswahili' || language === 'Sheng' ? 'sw-KE' : 'en-US'
    recognition.interimResults = true
    recognition.continuous = true
    recognition.maxAlternatives = 1
    recognition.onstart = () => { setIsListening(true); setError('') }
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0]?.transcript || '').join('').trim()
      const base = speechBaseTextRef.current
      const nextDraft = `${base}${base && transcript ? ' ' : ''}${transcript}`.slice(0, 2000)
      questionDraftRef.current = nextDraft
      setQuestion(nextDraft)
    }
    recognition.onerror = (event) => {
      const messages = {
        'not-allowed': 'Microphone permission was denied. Allow microphone access in your browser settings and try again.',
        'service-not-allowed': 'Speech recognition is blocked by the browser. Check microphone and site permissions.',
        'audio-capture': 'No microphone was found. Connect or enable a microphone and try again.',
        network: 'Speech recognition could not connect. Check your internet connection and try again.',
      }
      if (event.error === 'no-speech') return
      if (event.error !== 'aborted') setError(messages[event.error] || 'Voice typing stopped unexpectedly. Please try again or type your question.')
      if (event.error !== 'aborted') keepListeningRef.current = false
    }
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null
      if (!keepListeningRef.current) {
        setIsListening(false)
        return
      }
      speechBaseTextRef.current = questionDraftRef.current
      window.setTimeout(() => {
        if (keepListeningRef.current) startVoiceRecognition()
      }, 180)
    }
    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch {
      recognitionRef.current = null
      setIsListening(false)
      keepListeningRef.current = false
      setError('Could not start voice typing. Please try again or type your question.')
    }
  }

  const toggleVoiceInput = () => {
    if (keepListeningRef.current) {
      keepListeningRef.current = false
      if (recognitionRef.current) recognitionRef.current.stop()
      else setIsListening(false)
      return
    }
    setError('')
    speechBaseTextRef.current = question.trim()
    questionDraftRef.current = question.trim()
    keepListeningRef.current = true
    startVoiceRecognition()
  }

  const sendQuestion = async (event) => {
    event.preventDefault()
    const attachment = selectedFile
    const text = question.trim() || (attachment ? 'Please help me understand this document.' : '')
    if (!text || keepListeningRef.current || isSending || isLoadingHistory || isLoadingPreferences) return


    setMessages((current) => [...current, { role: 'user', content: text, ...(attachment ? { attachmentName: attachment.name } : {}) }])
    setError('')
    setIsSending(true)

    try {
      let data
      if (attachment) {
        const formData = new FormData()
        formData.append('question', text)
        formData.append('language', language)
        formData.append('attachment', attachment)
        ;({ data } = await api.post('/api/user/ai/chat/upload', formData))
      } else {
        ;({ data } = await api.post('/api/user/ai/chat', { question: text, language }))
      }
      setMessages((current) => [
        ...current,
        { role: 'assistant', content: data.reply },
      ])
      setQuestion('')
      questionDraftRef.current = ''

      if (attachment) {
        setSelectedFile(null)
        if (fileInputRef.current) fileInputRef.current.value = ''
      }
    } catch (requestError) {
      setQuestion(text)
      questionDraftRef.current = text

      setError(getErrorMessage(requestError))
    } finally {
      setIsSending(false)
    }
  }

  return (
    <section className='flex min-h-0 flex-1 flex-col overflow-hidden bg-surface-2/60 dark:bg-[#060d1a]'>
      <nav aria-label='AI Tutor tools' className='shrink-0 overflow-x-auto border-b border-slate-200 bg-white [scrollbar-width:none] dark:border-white/10 dark:bg-[#0c1528] [&::-webkit-scrollbar]:hidden'>
        <div className='mx-auto flex w-full max-w-[1440px] gap-0.5 px-1 sm:gap-2 sm:px-6 lg:px-8'>
          {visibleTools.map((tool) => (
            <button
              key={tool.id}
              type='button'
              onClick={() => {
                if (tool.id !== 'chat' && keepListeningRef.current) {
                  keepListeningRef.current = false
                  recognitionRef.current?.stop()
                  setIsListening(false)
                }
                setActiveTool(tool.id)
              }}
              aria-current={activeTool === tool.id ? 'page' : undefined}
              aria-label={tool.label}
              className={`shrink-0 border-b-2 px-2.5 py-2 text-xs font-semibold transition sm:px-3 sm:py-2.5 sm:text-sm ${activeTool === tool.id ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-300' : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
            >
              <span className='sm:hidden'>{tool.shortLabel}</span>
              <span className='hidden sm:inline'>{tool.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {activeTool === 'chat' ? (
        <div className='flex min-h-0 flex-1 flex-col px-2 py-2 sm:px-4 sm:py-3'>
          <div className='mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col overflow-hidden border border-slate-200/80 bg-white shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528]' style={{ borderRadius: '2rem 0.65rem 2rem 0.65rem' }}>
            <div className='min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4 lg:px-7'>
              <div className='mx-auto flex min-h-full w-full flex-col gap-3 sm:gap-4'>
          {messages.length === 0 && (
            <div className='flex flex-1 flex-col items-center justify-center py-8 text-center'>
              <Bot className='size-8 text-blue-600' aria-hidden='true' />
              <h2 className='mt-2 text-base font-semibold text-slate-900 dark:text-white'>What would you like to learn?</h2>
              <p className='mt-1 text-sm text-slate-500 dark:text-slate-400'>Ask a question below to start.</p>
            </div>
          )}

          {isLoadingHistory && (
            <p className='text-center text-sm text-slate-500 dark:text-slate-400' role='status'>Loading your saved conversation…</p>
          )}

          {messages.map((message, index) => {
            const isStudent = message.role === 'user'
            return (
                <div key={`${index}-${message.role}`} className={`flex items-start gap-2.5 sm:gap-3 ${isStudent ? 'flex-row-reverse' : ''}`}>
                <span className={`mt-1 flex size-7 shrink-0 items-center justify-center rounded-full sm:size-8 ${isStudent ? 'bg-blue-700 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300'}`}>
                  {isStudent ? <UserRound className='size-4' aria-hidden='true' /> : <Bot className='size-4' aria-hidden='true' />}
                </span>
                <div className={`max-w-[96%] whitespace-pre-wrap px-3.5 py-3 text-sm leading-6 shadow-sm sm:max-w-[96%] sm:px-5 sm:py-4 sm:text-[15px] ${isStudent ? 'rounded-[0.5rem_1.5rem_0.5rem_1.5rem] bg-blue-700 text-white' : 'rounded-[1.5rem_0.5rem_1.5rem_0.5rem] border border-slate-200 bg-white text-slate-800 dark:border-white/10 dark:bg-[#101c31] dark:text-slate-100'}`}>
                  {message.content}
                  {message.attachmentName && <p className='mt-2 flex items-center gap-1.5 border-t border-current/20 pt-2 text-xs opacity-90'><FileText className='size-3.5 shrink-0' aria-hidden='true' /><span className='break-all'>{message.attachmentName}</span></p>}
                </div>
              </div>
            )
          })}

          {isSending && (
            <div className='flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400' role='status'>
              <LoaderCircle className='size-4 animate-spin' aria-hidden='true' /> AI Tutor is preparing an answer…
            </div>
          )}
          {error && <p className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300' role='alert'>{error}</p>}
          <div ref={bottomRef} />
              </div>
            </div>

            <form onSubmit={sendQuestion} className='shrink-0 border-t border-slate-200/80 bg-transparent px-3 py-2.5 dark:border-white/10 sm:px-5 sm:py-3 lg:px-7'>
              {selectedFile && <div className='mx-auto mb-2 flex w-full max-w-[1600px] items-center gap-2 rounded-[0.8rem_0.3rem_0.8rem_0.3rem] border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-400/20 dark:bg-blue-400/10 dark:text-blue-100'>
                <FileText className='size-4 shrink-0' aria-hidden='true' />
                <span className='min-w-0 flex-1 truncate'>{selectedFile.name} · {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</span>
                <button type='button' onClick={() => { setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }} aria-label='Remove attachment' className='rounded-md p-1 hover:bg-blue-100 dark:hover:bg-white/10'><X className='size-4' aria-hidden='true' /></button>
              </div>}
              <div className='mx-auto flex w-full items-end gap-2 sm:gap-3'>
                <input
                  ref={fileInputRef}
                  type='file'
                  className='sr-only'
                  accept='.pdf,.txt,.docx,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                  aria-label='Choose a PDF, TXT, or DOCX attachment'
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    const supported = /\.(pdf|txt|docx)$/i.test(file.name)
                    if (!supported) {
                      setError('Choose a PDF, TXT, or DOCX file.')
                      event.target.value = ''
                      return
                    }
                    if (file.size > 10 * 1024 * 1024) {
                      setError('Attachments must be 10 MB or smaller.')
                      event.target.value = ''
                      return
                    }
                    setError('')
                    setSelectedFile(file)
                  }}
                />
                <button type='button' onClick={() => fileInputRef.current?.click()} disabled={isSending || isLoadingHistory} aria-label='Attach a PDF, TXT, or DOCX file' title='Attach a PDF, TXT, or DOCX file (10 MB max)' className='inline-flex h-12 w-11 shrink-0 items-center justify-center rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#101c31] dark:text-slate-300 dark:hover:bg-white/5'>
                  <Paperclip className='size-4' aria-hidden='true' />
                </button>
                <label className='sr-only' htmlFor='ai-tutor-question'>Your question</label>
                <textarea
                  id='ai-tutor-question'
                  value={question}
                  onChange={(event) => { setQuestion(event.target.value); questionDraftRef.current = event.target.value }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      event.currentTarget.form?.requestSubmit()
                    }
                  }}
                  maxLength={2000}
                  rows={2}
                  placeholder='Write your question…'
                  className='min-h-12 max-h-32 flex-1 resize-y rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900 sm:px-4 sm:py-3'
                />
                <button
                  type='button'
                  onClick={toggleVoiceInput}
                  disabled={isSending || isLoadingHistory}
                  aria-label={isListening ? 'Finish voice typing' : 'Start voice typing'}
                  aria-pressed={isListening}
                  title={speechSupported ? (isListening ? 'Finish voice typing; you can review and edit before sending' : 'Start voice typing') : 'Voice typing is not supported in this browser'}
                  className={`inline-flex h-12 w-11 shrink-0 items-center justify-center rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border transition disabled:cursor-not-allowed disabled:opacity-50 ${isListening ? 'border-green-300 bg-green-50 text-green-700 hover:bg-green-100 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:bg-[#101c31] dark:text-slate-300 dark:hover:bg-white/5'}`}
                >
                  {isListening ? <Check className='size-4' aria-hidden='true' /> : <Mic className='size-4' aria-hidden='true' />}
                </button>
                <button
                  type='submit'
                  disabled={(!question.trim() && !selectedFile) || isListening || isSending || isLoadingHistory || isLoadingPreferences}

                  aria-label='Send question'
                  className='inline-flex h-12 w-12 shrink-0 items-center justify-center gap-2 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] bg-blue-700 px-0 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-4'
                >
                  <Send className='size-4' aria-hidden='true' />
                  <span className='hidden sm:inline'>Send</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      ) : (
        activeTool === 'lesson-plan'
          ? <AiLessonPlan language={language} />
          : activeTool === 'preferences'
          ? <AiTutorPreferences onLanguageChange={setLanguage} />
          : <AiLearningTools key={activeTool} tool={activeTool} language={language} />
      )}
    </section>
  )
}

export default AiTutor
