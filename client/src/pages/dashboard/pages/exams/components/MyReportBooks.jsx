import React, { useEffect, useState } from 'react'
import { BookOpen } from 'lucide-react'
import Button from '../../../../../components/Button'
import useModal from '../../../../../hooks/useModal'
import { getMyExams } from '../../../../../lib/exam.requests'
import ReportBook from './ReportBook'

const cardRadius = { borderRadius: '1.35rem 0.45rem 1.35rem 0.45rem' }

const MyReportBooks = ({ refreshKey = 0 }) => {
  const { open } = useModal()
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')

    getMyExams()
      .then(({ exams = [] }) => {
        if (cancelled) return
        const grouped = new Map()
        exams.forEach((exam) => {
          const sitting = exam.examSitting
          if (!sitting || typeof sitting !== 'object') return
          const id = String(sitting._id || sitting.id || '')
          if (!id) return
          const group = grouped.get(id) || {
            id,
            title: sitting.title || 'Report book',
            className: exam.className || sitting.class?.className || 'Class',
            term: sitting.term || '',
            academicYear: sitting.academicYear || '',
            subjects: [],
          }
          const subject = exam.subject || exam.title
          if (subject && !group.subjects.includes(subject)) group.subjects.push(subject)
          grouped.set(id, group)
        })
        setGroups([...grouped.values()].sort((a, b) => a.title.localeCompare(b.title)))
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load report books.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [refreshKey])

  return (
    <section className='px-3 pb-3 sm:px-4'>
      <div className='rounded-2xl border border-blue-100 bg-blue-50/70 p-4 dark:border-blue-400/15 dark:bg-blue-500/5' style={cardRadius}>
        <div className='mb-3 flex items-start gap-3'>
          <span className='grid size-9 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'>
            <BookOpen className='size-4' />
          </span>
          <div>
            <h2 className='text-sm font-semibold text-gray-900 dark:text-white'>Report cards</h2>
            <p className='mt-0.5 text-xs text-gray-600 dark:text-gray-400'>Report books for your linked student or students appear here when their teacher records results.</p>
          </div>
        </div>

        {loading ? (
          <p className='text-xs text-gray-500 dark:text-gray-400'>Loading report cards…</p>
        ) : error ? (
          <p role='alert' className='text-sm text-rose-600 dark:text-rose-300'>{error}</p>
        ) : groups.length ? (
          <div className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'>
            {groups.map((group) => (
              <article key={group.id} className='rounded-xl border border-white bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#101b30]' style={cardRadius}>
                <div className='flex items-start justify-between gap-2'>
                  <div className='min-w-0'>
                    <h3 className='truncate text-sm font-semibold text-gray-900 dark:text-gray-100'>{group.title}</h3>
                    <p className='mt-0.5 text-xs text-gray-500 dark:text-gray-400'>
                      {[group.className, group.term, group.academicYear].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className='shrink-0 rounded-full bg-blue-50 px-2 py-1 text-[10px] font-medium text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'>
                    {group.subjects.length} subject{group.subjects.length === 1 ? '' : 's'}
                  </span>
                </div>
                <p className='mt-2 text-xs text-gray-600 dark:text-gray-300'>{group.subjects.join(' · ')}</p>
                <div className='mt-3'>
                  <Button type='button' variant='secondary' size='sm' onClick={() => open({
                    title: 'Report card',
                    description: group.title,
                    size: 'xl',
                    content: <ReportBook sittingId={group.id} isTeacher={false} />,
                  })}>
                    Open report card
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className='text-xs text-gray-500 dark:text-gray-400'>No report cards are available for your linked student or students yet. They will appear here after the teacher records results in a report book group.</p>
        )}
      </div>
    </section>
  )
}

export default MyReportBooks
