import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, GraduationCap, Save } from 'lucide-react'
import Button from '../../../../../components/Button'
import Select from '../../../components/Select'
import { getTeacherClasses, getTeacherCourses } from '../../../../../lib/teacher.requests'
import { createExam } from '../../../../../lib/exam.requests'
import useModal from '../../../../../hooks/useModal'

export default function SubjectResultExamForm({ sitting, onSuccess }) {
  const [classes, setClasses] = useState([])
  const [courses, setCourses] = useState([])
  const [coursesLoading, setCoursesLoading] = useState(false)
  const [classId, setClassId] = useState(String(sitting.class?._id || sitting.class || ''))
  const [courseId, setCourseId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { close } = useModal()
  const navigate = useNavigate()
  useEffect(() => { getTeacherClasses().then(d => setClasses(d.classes || [])).catch(e => setError(e.message)) }, [])
  useEffect(() => {
    let cancelled = false
    setCourseId('')
    if (!classId) { setCourses([]); setCoursesLoading(false); return }
    setCourses([])
    setCoursesLoading(true)
    getTeacherCourses(classId)
      .then(items => { if (!cancelled) setCourses(items) })
      .catch(e => { if (!cancelled) { setCourses([]); setError(e.message) } })
      .finally(() => { if (!cancelled) setCoursesLoading(false) })
    return () => { cancelled = true }
  }, [classId])
  const submit = async e => {
    e.preventDefault(); setError('')
    const course = courses.find(c => String(c._id || c.id) === courseId)
    if (!course) return setError('Select a subject first.')
    setBusy(true)
    try {
      const now = new Date(); const date = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`
      const created = await createExam({ title: `${course.courseName} · ${sitting.title}`, subject: course.courseName, course: courseId, class: classId, examType: 'other', examDate: new Date(`${date}T12:00:00`).toISOString(), startTime: '09:00', endTime: '10:00', duration: 60, totalMarks: 100, passingMarks: 40, status: 'completed', description: '', instructions: '', examSitting: sitting._id || sitting.id })
      onSuccess?.(); close(); navigate(`/dashboard/exams/${created.exam._id || created.exam.id}`)
    } catch (e2) { setError(e2.message || 'Could not add this subject to the report book.') } finally { setBusy(false) }
  }
  const sittingClassId = String(sitting.class?._id || sitting.class || '')
  const classOptions = classes.filter(c => String(c._id || c.id) === sittingClassId).map(c => ({ value: String(c._id || c.id), label: c.className || c.name || 'Class', description: c.classCode }))
  const courseOptions = courses.map(c => ({ value: String(c._id || c.id), label: c.courseName, description: c.courseCode }))
  return <form onSubmit={submit} className='flex flex-col gap-4'>
    {error && <p role='alert' className='rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'>{error}</p>}
    <p className='text-sm text-gray-500 dark:text-gray-400'>Choose a class and subject. You can enter the students’ marks after adding it.</p>
    <div className='grid gap-3 sm:grid-cols-2'>
      <Select name='classId' value={classId} onChange={e => setClassId(e.target.value)} options={classOptions} placeholder='Select class' icon={GraduationCap} label='Class' required />
      <Select name='courseId' value={courseId} onChange={e => setCourseId(e.target.value)} options={courseOptions} placeholder={classId ? 'Select subject / course' : 'Select a class first'} icon={BookOpen} label='Subject / course' required disabled={!classId || !courseOptions.length} />
    </div>
    <p className='text-xs text-gray-400'>
      {coursesLoading
        ? 'Loading subjects for this class…'
        : `${courses.length} active ${courses.length === 1 ? 'subject' : 'subjects'} available. Search or scroll inside the subject list to find one. `}
      Marks are recorded out of 100. Subject teachers see their assigned subjects; the assigned class teacher can select any active subject.
    </p>
    <div className='flex justify-end'><Button type='submit' disabled={busy || !classId || !courseId}>{busy ? 'Adding…' : <><Save className='size-4'/>Add subject</>}</Button></div>
  </form>
}
