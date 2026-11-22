import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { USER_ROLES } from '../../../../store/slices/uiSlice'
import { getMyDashboard } from '../../../../lib/dashboard.requests'
import PublishedTimetable from '../home/PublishedTimetable'
import TeacherTimetableManager from '../home/TeacherTimetableManager'

const cardRadius = { borderRadius: '1.6rem 0.45rem 1.6rem 0.45rem' }
const surface =
  'border border-gray-200/70 bg-white p-4 shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528]'

const Timetable = () => {
  const role = useSelector((state) => state.user.user?.role)
  const isTeacher = role === USER_ROLES.TEACHER
  const [classes, setClasses] = useState([])
  const [loading, setLoading] = useState(isTeacher)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!isTeacher) return
    let cancelled = false
    const loadTeacherClasses = async () => {
      setLoading(true)
      setError('')
      try {
        const dashboard = await getMyDashboard()
        if (!cancelled) setClasses(dashboard.classes || [])
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load your assigned classes.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadTeacherClasses()
    return () => { cancelled = true }
  }, [isTeacher, reloadKey])

  return (
    <section className='flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-3 sm:px-4'>
      <header className={`${surface} flex flex-col gap-1 sm:px-5 sm:py-4`} style={cardRadius}>
        <h1 className='text-[20px] font-semibold tracking-tight text-gray-900 dark:text-white'>Timetable</h1>
        <p className='text-[12px] text-gray-500 dark:text-gray-400'>
          {isTeacher
            ? 'View published schedules and manage drafts for classes where you are the designated class teacher.'
            : 'View the published timetable for your class or linked students.'}
        </p>
      </header>

      {isTeacher ? (
        loading ? (
          <div className={`${surface} animate-pulse text-[13px] text-gray-400`} style={cardRadius} aria-busy='true'>
            Loading your classes…
          </div>
        ) : error ? (
          <div className={`${surface} space-y-3`} style={cardRadius}>
            <p role='alert' className='text-[13px] text-rose-600 dark:text-rose-300'>{error}</p>
            <button
              type='button'
              onClick={() => setReloadKey((key) => key + 1)}
              className='rounded-lg bg-gray-100 px-3 py-2 text-[12px] font-semibold text-gray-700 dark:bg-white/10 dark:text-gray-100'
            >
              Retry
            </button>
          </div>
        ) : (
          <TeacherTimetableManager classes={classes} />
        )
      ) : (
        <PublishedTimetable title='Published timetable' showMeta />
      )}
    </section>
  )
}

export default Timetable
