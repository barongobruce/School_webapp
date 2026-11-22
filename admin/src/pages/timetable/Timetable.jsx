import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Search } from 'lucide-react'
import { getClasses } from '../../lib/class.requests'
import { getAdminTimetables } from '../../lib/timetable.requests'

const cardRadius = { borderRadius: '1.6rem 0.45rem 1.6rem 0.45rem' }
const chipRadius = { borderRadius: '0.85rem 0.25rem 0.85rem 0.25rem' }
const surface =
  'border border-gray-200/70 bg-white p-4 shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528]'
const field = 'form-field w-full rounded-lg px-3 py-2 text-[12px] text-gray-800 dark:text-gray-100'

const Timetable = () => {
  const [search, setSearch] = useState('')
  const [classes, setClasses] = useState([])
  const [selectedClass, setSelectedClass] = useState(null)
  const [classLoading, setClassLoading] = useState(true)
  const [classError, setClassError] = useState('')
  const [records, setRecords] = useState([])
  const [timetableLoading, setTimetableLoading] = useState(false)
  const [timetableError, setTimetableError] = useState('')

  useEffect(() => {
    let live = true
    const timeout = window.setTimeout(async () => {
      setClassLoading(true)
      setClassError('')
      try {
        const result = await getClasses({ search: search.trim() })
        if (!live) return
        const nextClasses = result.classes || []
        setClasses(nextClasses)
        setSelectedClass((current) =>
          current && nextClasses.some((item) => String(item._id || item.id) === String(current._id || current.id))
            ? nextClasses.find((item) => String(item._id || item.id) === String(current._id || current.id))
            : null,
        )
      } catch (err) {
        if (live) setClassError(err.message || 'Could not load classes.')
      } finally {
        if (live) setClassLoading(false)
      }
    }, 200)

    return () => {
      live = false
      window.clearTimeout(timeout)
    }
  }, [search])

  const selectedId = selectedClass?._id || selectedClass?.id || ''

  useEffect(() => {
    let live = true
    if (!selectedId) {
      return () => { live = false }
    }

    const loadTimetables = async () => {
      setTimetableLoading(true)
      setTimetableError('')
      try {
        const result = await getAdminTimetables({ classId: selectedId })
        if (live) setRecords(result.timetables || [])
      } catch (err) {
        if (live) {
          setRecords([])
          setTimetableError(err.message || 'Could not load this class timetable.')
        }
      } finally {
        if (live) setTimetableLoading(false)
      }
    }

    loadTimetables()
    return () => { live = false }
  }, [selectedId])

  const sortedRecords = useMemo(
    () => [...records].sort((a, b) => {
      const yearOrder = String(b.academicYear || '').localeCompare(String(a.academicYear || ''))
      return yearOrder || String(a.term || '').localeCompare(String(b.term || ''))
    }),
    [records],
  )

  return (
    <section className='flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-3 sm:px-4'>
      <header className={`${surface} flex flex-col gap-1 sm:px-5 sm:py-4`} style={cardRadius}>
        <h1 className='text-[20px] font-semibold tracking-tight text-gray-900 dark:text-white'>Timetable</h1>
        <p className='text-[12px] text-gray-500 dark:text-gray-400'>Choose a class to view its timetable. This admin view is read-only.</p>
      </header>

      <div className='grid min-h-0 gap-4 xl:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.7fr)]'>
        <section className={`${surface} flex min-h-0 flex-col gap-3`} style={cardRadius}>
          <div>
            <h2 className='text-[14px] font-semibold text-gray-900 dark:text-white'>Classes</h2>
            <p className='mt-1 text-[11px] text-gray-500 dark:text-gray-400'>Select one class to see its current timetable.</p>
          </div>
          <label className='relative block'>
            <Search className='pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-gray-400' />
            <input
              className={`${field} pl-9`}
              type='search'
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder='Search class name or code'
              aria-label='Search classes'
            />
          </label>
          {classError ? <p role='alert' className='text-[12px] text-rose-600 dark:text-rose-300'>{classError}</p> : null}
          {classLoading ? <p className='text-[12px] text-gray-500 dark:text-gray-400'>Loading classes…</p> : null}
          {!classLoading && !classError && !classes.length ? (
            <p className='py-5 text-center text-[12px] text-gray-500 dark:text-gray-400'>No matching classes found.</p>
          ) : null}
          <ul className='min-h-0 space-y-2 overflow-y-auto pr-1'>
            {classes.map((classItem) => {
              const id = classItem._id || classItem.id
              const active = String(id) === String(selectedId)
              const teacherName = classItem.classTeacher?.user
                ? [classItem.classTeacher.user.firstName, classItem.classTeacher.user.lastName].filter(Boolean).join(' ')
                : classItem.classTeacher?.name || ''
              return (
                <li key={id}>
                  <button
                    type='button'
                    onClick={() => setSelectedClass(classItem)}
                    aria-pressed={active}
                    className={`flex w-full items-center gap-3 border p-3 text-left transition-colors ${active ? 'border-blue-300 bg-blue-50 dark:border-blue-400/40 dark:bg-blue-500/10' : 'border-gray-100 bg-gray-50/70 hover:bg-blue-50/70 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-blue-500/10'}`}
                    style={cardRadius}
                  >
                    <span className='grid size-9 shrink-0 place-items-center bg-blue-100 text-[11px] font-semibold text-blue-800 dark:bg-blue-500/20 dark:text-blue-300' style={chipRadius}>
                      {(classItem.className || classItem.classCode || '?')[0]}
                    </span>
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate text-[12px] font-semibold text-gray-900 dark:text-white'>{classItem.className || 'Class'}</span>
                      <span className='mt-0.5 block truncate text-[10px] text-gray-500 dark:text-gray-400'>{classItem.classCode || 'No class code'}{teacherName ? ` · ${teacherName}` : ''}</span>
                    </span>
                    <CalendarDays className='size-4 shrink-0 text-blue-700 dark:text-blue-300' />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        <section className={`${surface} min-h-72 space-y-4`} style={cardRadius}>
          {!selectedClass ? (
            <div className='grid min-h-56 place-items-center text-center'>
              <div>
                <CalendarDays className='mx-auto size-7 text-blue-600 dark:text-blue-300' />
                <p className='mt-3 text-[13px] font-semibold text-gray-900 dark:text-white'>Choose a class</p>
                <p className='mt-1 text-[11px] text-gray-500 dark:text-gray-400'>The selected class timetable will appear here.</p>
              </div>
            </div>
          ) : (
            <>
              <header className='border-b border-gray-100 pb-3 dark:border-white/10'>
                <h2 className='text-[16px] font-semibold text-gray-900 dark:text-white'>{selectedClass.className}</h2>
                <p className='mt-1 text-[11px] text-gray-500 dark:text-gray-400'>{selectedClass.classCode || ''} · Published schedule only</p>
              </header>
              {timetableError ? <p role='alert' className='text-[12px] text-rose-600 dark:text-rose-300'>{timetableError}</p> : null}
              {timetableLoading ? <p role='status' className='text-[12px] text-gray-500 dark:text-gray-400'>Loading timetable…</p> : null}
              {!timetableLoading && !timetableError && !sortedRecords.length ? (
                <p className='rounded-xl bg-gray-50 px-4 py-8 text-center text-[12px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400' style={chipRadius}>No timetable has been published for this class yet.</p>
              ) : null}
              <div className='space-y-4'>
                {sortedRecords.map((record) => (
                  <article key={record.id} className='space-y-2 border-t border-gray-100 pt-3 first:border-0 first:pt-0 dark:border-white/10'>
                    <header className='flex flex-wrap items-center justify-between gap-2 text-[12px]'>
                      <h3 className='font-semibold text-gray-900 dark:text-white'>{record.academicYear} · {record.term}</h3>
                      <span className='text-[10px] text-emerald-700 dark:text-emerald-300'>{record.isPublished ? `Published ${record.publishedAt ? new Date(record.publishedAt).toLocaleDateString() : ''}` : 'Not published'}</span>
                    </header>
                    {record.publishedEntries?.length ? (
                      <ul className='grid gap-2 sm:grid-cols-2 2xl:grid-cols-3'>
                        {record.publishedEntries.map((entry) => (
                          <li key={entry.id} className='border border-gray-100 bg-gray-50 px-3 py-2.5 text-[11px] dark:border-white/10 dark:bg-white/[0.03]' style={chipRadius}>
                            <p className='font-semibold text-gray-900 dark:text-white'>{entry.dayOfWeek} · {entry.startTime}–{entry.endTime}</p>
                            <p className='mt-1 text-gray-700 dark:text-gray-200'>{entry.courseName || entry.label || entry.slotType}</p>
                            <p className='mt-0.5 text-gray-500 dark:text-gray-400'>{[entry.teacherName, entry.room].filter(Boolean).join(' · ') || '—'}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className='text-[11px] text-gray-500 dark:text-gray-400'>No published entries in this term.</p>
                    )}
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </section>
  )
}

export default Timetable
