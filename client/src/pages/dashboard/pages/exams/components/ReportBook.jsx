import React, { useEffect, useState } from 'react'
import { Download, Image, Save } from 'lucide-react'
import {
  getExamSittingReport,
  saveStudentReportRemark,
  updateExamSittingBranding,
} from '../../../../../lib/exam.requests'
import useModal from '../../../../../hooks/useModal'
import Button from '../../../../../components/Button'
import logo from '../../../../../assets/logo sm.png'
import { downloadDocumentJpg, downloadDocumentPdf } from '../../aiTutor/aiTutorDownloads'

const alternatingCorners = { borderRadius: '1.35rem 0.45rem 1.35rem 0.45rem' }
const cellBorder = { borderRight: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }
const sittingPeriodLabel = (sitting = {}) => {
  const title = String(sitting.title || '').trim()
  const term = String(sitting.term || '').trim()
  const year = String(sitting.academicYear || '').trim()
  const termAlreadyInTitle = term && title.toLowerCase().includes(term.toLowerCase())
  return [title, term && !termAlreadyInTitle ? term : '', year].filter(Boolean).join(' ')
}

const ReportBook = ({ sittingId, isTeacher }) => {
  const { close } = useModal()
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState('')
  const [branding, setBranding] = useState({ schoolName: 'Barongo Academy', motto: 'To the Uttermost', logoUrl: '' })
  const [teacherRemarks, setTeacherRemarks] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [saving, setSaving] = useState(false)
  const [savingRemarks, setSavingRemarks] = useState(false)

  useEffect(() => {
    let cancelled = false
    getExamSittingReport(sittingId)
      .then((value) => {
        if (cancelled) return
        setData(value)
        const brand = value.sitting || {}
        setBranding({
          schoolName: brand.schoolName || 'Barongo Academy',
          motto: brand.motto || 'To the Uttermost',
          logoUrl: brand.logoUrl || '',
        })
        setSelected(value.reports?.[0]?.studentId || '')
      })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not load report book.') })
    return () => { cancelled = true }
  }, [sittingId])

  const report = data?.reports?.find((item) => item.studentId === selected)
  const reportTitle = report
    ? `Report Card - ${report.name} - ${sittingPeriodLabel(data?.sitting) || 'School Year'}`
    : 'Student Report Card'
  const reportText = report ? [
    branding.schoolName,
    branding.motto,
    'STUDENT REPORT CARD',
    sittingPeriodLabel(data?.sitting),
    '',
    `Student Name: ${report.name}`,
    `Admission No: ${report.admissionNumber || '—'}`,
    `Class: ${report.className || '—'}`,
    '',
    'SUBJECT RESULTS',
    'Subject | Marks | Grade | Comment',
    ...report.subjects.map((item) => `${item.subject} | ${item.hasResult ? (item.isAbsent ? 'Absent' : `${item.marksObtained} / ${item.totalMarks}`) : '—'} | ${item.grade || '—'} | ${item.remarks || '—'}`),
    '',
    `Total Marks: ${report.totalMarks} / ${report.possibleMarks}`,
    `Mean Grade: ${report.meanGrade || 'Pending'}`,
    '',
    'TEACHER’S REMARKS',
    teacherRemarks || '—',
    '',
    'Teacher’s Signature: ____________________    Date: ______________',
    'Principal’s Signature: __________________    Date: ______________',
  ].filter((line) => line !== null && line !== undefined).join('\n') : ''

  const downloadReport = async (format) => {
    if (!report) return
    setError('')
    try {
      if (format === 'jpg') await downloadDocumentJpg(reportTitle, reportText)
      else downloadDocumentPdf(reportTitle, reportText)
    } catch (err) {
      setError(err.message || `Could not create the report card ${format.toUpperCase()}.`)
    }
  }

  useEffect(() => {
    setTeacherRemarks(report?.teacherRemarks || '')
    setSuccess('')
  }, [report?.studentId])

  const saveBrand = async () => {
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const sitting = await updateExamSittingBranding(sittingId, branding)
      setBranding({ schoolName: sitting.schoolName, motto: sitting.motto, logoUrl: sitting.logoUrl })
      setSuccess('Report heading saved.')
    } catch (err) { setError(err.message || 'Could not save report heading.') }
    finally { setSaving(false) }
  }

  const saveRemarks = async () => {
    if (!report) return
    setSavingRemarks(true)
    setError('')
    setSuccess('')
    try {
      await saveStudentReportRemark(sittingId, report.studentId, teacherRemarks)
      setData((current) => ({
        ...current,
        reports: current.reports.map((item) => item.studentId === report.studentId
          ? { ...item, teacherRemarks }
          : item),
      }))
      setSuccess('Teacher’s remark saved to this student’s report.')
    } catch (err) { setError(err.message || 'Could not save teacher’s remark.') }
    finally { setSavingRemarks(false) }
  }

  return (
    <div className='flex flex-col gap-4'>
      {error ? <p role='alert' className='no-print rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'>{error}</p> : null}
      {success ? <p role='status' className='no-print rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'>{success}</p> : null}

      {isTeacher && data ? (
        <div className='no-print grid gap-2 rounded-2xl bg-gray-50 p-3 dark:bg-white/5 sm:grid-cols-[1fr_1fr_1fr_auto]' style={alternatingCorners}>
          <input aria-label='School name' className='rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#101b30]' value={branding.schoolName} onChange={(event) => setBranding({ ...branding, schoolName: event.target.value })} />
          <input aria-label='School motto' className='rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#101b30]' value={branding.motto} onChange={(event) => setBranding({ ...branding, motto: event.target.value })} />
          <input aria-label='School logo URL' className='rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#101b30]' placeholder='Logo image URL (optional)' value={branding.logoUrl} onChange={(event) => setBranding({ ...branding, logoUrl: event.target.value })} />
          <Button type='button' size='sm' disabled={saving} onClick={saveBrand}><Save className='size-3.5' />{saving ? 'Saving…' : 'Save heading'}</Button>
        </div>
      ) : null}

      {data?.reports?.length > 1 ? (
        <label className='no-print flex items-center gap-3 text-sm'>Student
          <select value={selected} onChange={(event) => setSelected(event.target.value)} className='min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#101b30]'>
            {data.reports.map((item) => <option key={item.studentId} value={item.studentId}>{item.name}</option>)}
          </select>
        </label>
      ) : null}

      {report ? (
        <article className='report-book-page mx-auto w-full max-w-[900px] bg-white p-4 text-slate-900 sm:p-7'>
          <header className='flex items-center justify-between gap-3 border-b-2 border-blue-700 pb-4'>
            <div className='flex min-w-0 items-center gap-3 sm:gap-4'>
              <img
                src={branding.logoUrl || logo}
                alt='Barongo Academy logo'
                style={{ width: 80, height: 80, objectFit: 'contain', flexShrink: 0 }}
              />
              <div className='min-w-0'>
                <h2 className='text-xl font-bold tracking-tight text-[#0b1c43] sm:text-2xl'>{branding.schoolName}</h2>
                <p className='text-sm italic text-slate-600'>{branding.motto}</p>
              </div>
            </div>
            {report.photo ? (
              <img
                src={report.photo}
                alt={`${report.name}'s profile`}
                className='shrink-0 rounded-xl border border-slate-300'
                style={{ width: 84, height: 84, objectFit: 'cover' }}
              />
            ) : (
              <div
                className='grid shrink-0 place-items-center rounded-xl border border-slate-300 bg-blue-100 text-lg font-bold text-[#0b1c43]'
                style={{ width: 84, height: 84 }}
                aria-label={`${report.name} profile photo unavailable`}
              >
                {report.name?.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?'}
              </div>
            )}
          </header>

          <div className='py-4 text-center'>
            <h1 className='text-2xl font-bold tracking-tight text-[#0b1c43] sm:text-3xl'>Student Report Card</h1>
            <p className='mt-1 text-base font-semibold text-slate-700'>{sittingPeriodLabel(data.sitting)}</p>
          </div>

          <section className='mb-4 overflow-hidden border border-slate-500' style={alternatingCorners} aria-label='Student details'>
            {[
              ['Student Name', report.name],
              ['Admission No', report.admissionNumber || '—'],
              ['Class', report.className || '—'],
            ].map(([label, value], index) => (
              <div key={label} className={`grid grid-cols-[minmax(8rem,0.8fr)_minmax(0,2fr)] text-sm sm:text-base ${index < 2 ? 'border-b border-slate-300' : ''}`}>
                <span className='bg-blue-100 px-3 py-2 font-semibold text-[#0b1c43]'>{label}:</span>
                <span className='px-3 py-2'>{value}</span>
              </div>
            ))}
          </section>

          <div className='mb-3 overflow-hidden border border-slate-500' style={alternatingCorners}>
            <table className='w-full table-fixed border-separate border-spacing-0 text-left text-xs sm:text-sm' aria-label='Subject marks'>
              <colgroup><col className='w-[31%]' /><col className='w-[17%]' /><col className='w-[15%]' /><col className='w-[37%]' /></colgroup>
              <thead>
                <tr className='bg-blue-100 text-[#0b1c43]'>
                  {['Subject', 'Marks', 'Grade', 'Comment'].map((heading, index) => <th key={heading} className={`px-2 py-2.5 font-bold sm:px-3 ${index < 3 ? 'border-r border-slate-400' : ''}`} style={cellBorder}>{heading}</th>)}
                </tr>
              </thead>
              <tbody>
                {report.subjects.map((item, index) => (
                  <tr key={`${item.subject}-${index}`} className='h-10 sm:h-11'>
                    <td className='px-2 py-2 sm:px-3' style={cellBorder}>{item.subject}</td>
                    <td className='px-2 py-2 sm:px-3' style={cellBorder}>{item.hasResult ? (item.isAbsent ? 'Absent' : `${item.marksObtained} / ${item.totalMarks}`) : '—'}</td>
                    <td className='px-2 py-2 sm:px-3' style={cellBorder}>{item.grade || '—'}</td>
                    <td className='px-2 py-2 sm:px-3' style={cellBorder}>{item.remarks || '—'}</td>
                  </tr>
                ))}
                {!report.subjects.length ? <tr><td colSpan={4} className='px-3 py-5 text-center text-slate-500'>No courses are assigned to this student in this class.</td></tr> : null}
              </tbody>
            </table>
          </div>

          <section className='mb-4 grid grid-cols-2 overflow-hidden border border-slate-500 bg-blue-100 text-sm sm:text-base' style={alternatingCorners} aria-label='Overall result'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-r border-slate-500 px-3 py-2.5'><strong>Total Marks</strong><span className='font-semibold tabular-nums'>{report.totalMarks} / {report.possibleMarks}</span></div>
            <div className='flex flex-wrap items-center justify-between gap-2 px-3 py-2.5'><strong>Mean Grade</strong><span className='font-semibold'>{report.meanGrade || 'Pending'}</span></div>
          </section>
          {report.recordedSubjectCount < report.subjectCount ? <p className='-mt-2 mb-3 text-right text-[10px] text-slate-500'>Marks recorded for {report.recordedSubjectCount} of {report.subjectCount} subjects</p> : null}

          <section className='mb-5 overflow-hidden border border-slate-500' style={alternatingCorners}>
            <h2 className='bg-blue-100 px-3 py-2 font-bold text-[#0b1c43]'>Teacher’s Remarks</h2>
            {isTeacher ? <textarea aria-label='Teacher’s overall remark' value={teacherRemarks} onChange={(event) => setTeacherRemarks(event.target.value)} maxLength={2000} rows={4} placeholder='Write an overall comment for this student…' className='w-full resize-y bg-white px-3 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400' /> : <div className='min-h-24 whitespace-pre-wrap px-3 py-3 text-sm text-slate-800'>{report.teacherRemarks}</div>}
          </section>

          <footer className='grid grid-cols-2 gap-4 text-xs sm:gap-6 sm:text-sm'>
            {['Teacher’s Signature', 'Principal’s Signature'].map((label) => (
              <section key={label} className='overflow-hidden border border-slate-500' style={alternatingCorners}>
                <h2 className='bg-blue-100 px-3 py-2 font-bold text-[#0b1c43]'>{label}</h2>
                <div className='space-y-3 px-3 py-3 text-slate-800'><p className='flex items-end gap-2'>Signature: <span className='mb-1 flex-1 border-b border-slate-700' /></p><p className='flex items-end gap-2'>Date: <span className='mb-1 flex-1 border-b border-slate-700' /></p></div>
              </section>
            ))}
          </footer>
        </article>
      ) : data ? <p className='rounded-xl bg-gray-50 p-6 text-center text-sm text-gray-500 dark:bg-white/5'>No report is available for this account yet.</p> : !error ? <p className='p-8 text-center text-sm text-gray-500'>Loading report book…</p> : null}

      <div className='no-print flex flex-wrap justify-end gap-2'>
        <Button type='button' variant='secondary' size='sm' onClick={close}>Close</Button>
        {isTeacher ? <Button type='button' variant='secondary' size='sm' disabled={!report || savingRemarks} onClick={saveRemarks}><Save className='size-3.5' />{savingRemarks ? 'Saving…' : 'Save teacher remark'}</Button> : null}
        <Button type='button' variant='secondary' size='sm' disabled={!report} onClick={() => downloadReport('jpg')}><Image className='size-3.5' />Download JPG</Button>
        <Button type='button' size='sm' disabled={!report} onClick={() => downloadReport('pdf')}><Download className='size-3.5' />Download PDF</Button>
      </div>
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          body * { visibility: hidden !important; }
          .report-book-page, .report-book-page * { visibility: visible !important; }
          .report-book-page { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; color: #0f172a !important; }
          .no-print { display: none !important; }
          .report-book-page section, .report-book-page footer { break-inside: avoid; }
          .report-book-page tr { break-inside: avoid; }
        }
      `}</style>
    </div>
  )
}

export default ReportBook
