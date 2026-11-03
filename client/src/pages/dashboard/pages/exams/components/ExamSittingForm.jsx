import React, { useEffect, useState } from 'react'
import { GraduationCap, Save } from 'lucide-react'
import { createExamSitting } from '../../../../../lib/exam.requests'
import { getTeacherClasses } from '../../../../../lib/teacher.requests'
import Button from '../../../../../components/Button'
import IconInput from '../../../components/IconInput'
import Select from '../../../components/Select'
import useModal from '../../../../../hooks/useModal'

const ExamSittingForm = ({ onSuccess }) => {
  const [classes, setClasses] = useState([])
  const [form, setForm] = useState({ title: '', classId: '', academicYear: '', term: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { close } = useModal()
  useEffect(() => { getTeacherClasses().then((data) => setClasses(data.classes || [])).catch((err) => setError(err.message)) }, [])
  const options = classes.map((item) => ({ value: String(item._id || item.id), label: item.className || item.name || 'Class' }))
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('')
    try { const sitting = await createExamSitting({ title: form.title, class: form.classId, academicYear: form.academicYear, term: form.term }); onSuccess?.(sitting); close() }
    catch (err) { setError(err.message || 'Could not create exam sitting.') }
    finally { setBusy(false) }
  }
  return <form onSubmit={submit} className='flex flex-col gap-4'>
    {error ? <p role='alert' className='text-sm text-rose-600'>{error}</p> : null}
    <p className='text-sm text-gray-500 dark:text-gray-400'>Create a group such as “End Term 2”. Subject exams can be linked to it later; single subject tests can stay separate.</p>
    <IconInput name='title' value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder='e.g. End Term 2' icon={Save} required maxLength={100} />
    <Select name='classId' value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} options={options} placeholder='Select class' icon={GraduationCap} label='Class' required />
    <div className='grid gap-3 sm:grid-cols-2'>
      <IconInput name='academicYear' value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} placeholder='Academic year (optional)' />
      <IconInput name='term' value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} placeholder='Term (optional)' />
    </div>
    <div className='flex justify-end'><Button type='submit' disabled={busy || !classes.length}>{busy ? 'Saving…' : 'Create exam sitting'}</Button></div>
  </form>
}
export default ExamSittingForm
