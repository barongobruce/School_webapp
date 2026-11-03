import React, { useEffect, useState } from 'react'
import { BookOpen, Plus } from 'lucide-react'
import Button from '../../../../../components/Button'
import TrashRecordButton from '../../../components/TrashRecordButton'
import { getTeacherExamSittings, getTeacherExams } from '../../../../../lib/exam.requests'

const radius = { borderRadius: '1.35rem 0.45rem 1.35rem 0.45rem' }

const ExamSittingsList = ({ refreshKey, onAddSubjectExam }) => {
  const [sittings, setSittings] = useState([])
  const [exams, setExams] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    Promise.all([getTeacherExamSittings(), getTeacherExams()])
      .then(([nextSittings, nextExams]) => {
        if (!cancelled) { setSittings(nextSittings); setExams(nextExams) }
      })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not load report-book groups.') })
    return () => { cancelled = true }
  }, [refreshKey])

  if (!sittings.length && !error) return null
  return <section className='px-3 pb-3 sm:px-4'>
    <div className='rounded-2xl border border-blue-100 bg-blue-50/70 p-4 dark:border-blue-400/15 dark:bg-blue-500/5' style={radius}>
      <div className='mb-3 flex items-start gap-3'>
        <span className='grid size-9 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'><BookOpen className='size-4' /></span>
        <div><h2 className='text-sm font-semibold text-gray-900 dark:text-white'>Report book groups</h2><p className='mt-0.5 text-xs text-gray-600 dark:text-gray-400'>Add each subject exam to the matching group. When results are recorded, students and guardians can open the combined report book.</p></div>
      </div>
      {error ? <p role='alert' className='text-sm text-rose-600'>{error}</p> : <div className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'>
        {sittings.map((sitting) => {
          const sittingId = String(sitting._id || sitting.id)
          const linked = exams.filter((exam) => String(exam.examSitting?._id || exam.examSitting || '') === sittingId)
          return <article key={sittingId} className='rounded-xl border border-white bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#101b30]'>
            <div className='flex items-start justify-between gap-2'><div><h3 className='text-sm font-semibold text-gray-900 dark:text-gray-100'>{sitting.title}</h3><p className='mt-0.5 text-xs text-gray-500 dark:text-gray-400'>{sitting.class?.className || 'Class'}{sitting.term ? ` · ${sitting.term}` : ''}{sitting.academicYear ? ` · ${sitting.academicYear}` : ''}</p></div><span className='rounded-full bg-blue-50 px-2 py-1 text-[10px] font-medium text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'>{linked.length} subject{linked.length === 1 ? '' : 's'}</span></div>
            {linked.length ? <p className='mt-2 text-xs text-gray-600 dark:text-gray-300'>{linked.map((exam) => exam.subject || exam.title).join(' · ')}</p> : <p className='mt-2 text-xs text-gray-500'>No subject exams added yet.</p>}
            <div className='mt-3 flex flex-wrap items-center gap-2'><Button type='button' variant='secondary' size='sm' onClick={() => onAddSubjectExam?.(sitting)}><Plus className='size-3.5' />Add subject exam</Button><TrashRecordButton type='report' id={sittingId} canDelete={sitting.canDelete} onDone={() => window.location.reload()} /></div>
          </article>
        })}
      </div>}
    </div>
  </section>
}

export default ExamSittingsList
