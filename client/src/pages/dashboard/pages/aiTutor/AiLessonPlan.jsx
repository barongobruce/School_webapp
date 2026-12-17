import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { Download, FileText, LoaderCircle, Plus, Save, Sparkles, Trash2 } from 'lucide-react'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import { api, getErrorMessage } from '../../../../lib/api'

const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const listText = (value) => Array.isArray(value) ? value.join('\n') : String(value ?? '')
const lines = (value) => value.split('\n').map((item) => item.trim()).filter(Boolean)
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const downloadBlob = (blob, filename) => {
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 1500)
}

const normalizePlanForTemplate = (plan) => {
  if (!plan) return plan
  const content = plan.content || {}
  const stages = Array.isArray(content.lessonDevelopment) ? content.lessonDevelopment : []
  const intro = stages.find((stage) => /^(intro(duction)?)/i.test(stage.stage || ''))
  const conclusion = stages.find((stage) => /^(conclusion|closure)/i.test(stage.stage || ''))
  if (Number.isInteger(content.introductionDurationMinutes) && Number.isInteger(content.conclusionDurationMinutes)) return plan
  if (!intro || !conclusion) return plan
  return {
    ...plan,
    content: {
      ...content,
      introductionDurationMinutes: Number(content.introductionDurationMinutes) || Number(intro.durationMinutes) || 1,
      conclusionDurationMinutes: Number(content.conclusionDurationMinutes) || Number(conclusion.durationMinutes) || 1,
      lessonDevelopment: stages.filter((stage) => stage !== intro && stage !== conclusion),
    },
  }
}

const createExportPages = (plan) => {
  const content = plan.content || {}
  const lessonTime = plan.startTime && plan.endTime ? `${plan.startTime}–${plan.endTime}` : 'Time not specified'
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:-20000px;top:0;z-index:-1;background:#fff;color:#172033;font-family:Arial,sans-serif;'
  document.body.appendChild(host)

  const pageNodes = []
  const createPage = () => {
    const page = document.createElement('div')
    page.className = 'lesson-export-page'
    page.style.cssText = 'box-sizing:border-box;width:794px;height:1123px;padding:42px 44px 38px;background:#fff;color:#172033;overflow:hidden;display:flex;flex-direction:column;'
    page.innerHTML = `<header style="border-bottom:2px solid #1d4ed8;padding-bottom:12px;margin-bottom:16px"><div style="font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#1d4ed8;font-weight:bold">Lesson Plan</div><h1 style="font-size:23px;margin:6px 0">${escapeHtml(plan.subject)} — ${escapeHtml(plan.subStrand)}</h1><div style="font-size:13px">${escapeHtml(plan.grade)}${plan.className ? ` · ${escapeHtml(plan.className)}` : ''} · ${escapeHtml(plan.strand)} · ${escapeHtml(plan.lessonDate)} · ${escapeHtml(lessonTime)} · ${plan.durationMinutes} min</div></header><main class="lesson-export-content" style="flex:1;overflow:hidden"></main><footer class="lesson-export-footer" style="font-size:10px;color:#64748b;border-top:1px solid #cbd5e1;padding-top:7px;margin-top:8px;text-align:right"></footer>`
    host.appendChild(page)
    pageNodes.push(page)
    return page.querySelector('main')
  }
  let current = createPage()
  const maxContentHeight = 930
  const addBlock = (html) => {
    const block = document.createElement('section')
    block.style.cssText = 'font-size:12px;line-height:1.4;margin:0 0 12px;overflow-wrap:anywhere;'
    block.innerHTML = html
    current.appendChild(block)
    if (current.scrollHeight > maxContentHeight && current.children.length > 1) {
      current.removeChild(block)
      current = createPage()
      current.appendChild(block)
    }
  }
  const heading = (text) => `<h2 style="font-size:15px;margin:0 0 7px;color:#0f172a">${escapeHtml(text)}</h2>`
  const paragraphs = (value) => escapeHtml(Array.isArray(value) ? value.join(' · ') : value || '—').replace(/\n/g, '<br>')
  const field = (label, value) => `<p style="margin:4px 0"><b>${escapeHtml(label)}:</b> ${paragraphs(value)}</p>`

  addBlock(`${heading('Lesson Details')}<table style="width:100%;border-collapse:collapse;font-size:11px"><tbody>${[
        ['School', content.schoolName || '____________________________'], ['Learning Area', plan.subject], ['Grade / Class', `${plan.grade}${plan.className ? ` · ${plan.className}` : ''}`], ['Date', new Date(plan.lessonDate).toLocaleDateString()], ['Time', lessonTime], ['Duration', `${plan.durationMinutes} minutes`], ['Roll / Attendance', content.rollAttendance || '________________']
  ].map(([label, value]) => `<tr><th style="text-align:left;width:24%;border:1px solid #cbd5e1;padding:5px">${escapeHtml(label)}</th><td style="border:1px solid #cbd5e1;padding:5px">${escapeHtml(value)}</td></tr>`).join('')}</tbody></table>`)
  addBlock(`${heading('Curriculum Information')}${field('Strand / Theme / Topic', plan.strand)}${field('Sub-strand', plan.subStrand)}${field('Specific Learning Outcomes', content.specificLearningOutcomes)}${field('Key Inquiry Question', content.keyInquiryQuestion)}${field('Core Competencies', content.coreCompetencies)}${field('Values', content.values)}${field('Pertinent and Contemporary Issues (PCIs)', content.pcis)}`)
  addBlock(`${heading('Learning Resources')}${field('Resources', content.learningResources)}`)
  addBlock(`${heading('Organization of Learning')}${field('Learning environment and preparation', content.organisation)}`)
  addBlock(`${heading('Introduction')}${field('Allocated duration', content.introductionDurationMinutes ? `${content.introductionDurationMinutes} minutes` : '—')}${field('Introduction and prior-knowledge connection', content.introduction)}`)
  addBlock(`${heading('Lesson Development')}`)
  for (const [index, step] of (content.lessonDevelopment || []).entries()) {
    addBlock(`<div style="border:1px solid #94a3b8;padding:9px 10px;border-radius:4px"><h3 style="font-size:13px;margin:0 0 6px;color:#1e3a8a">${escapeHtml(step.stage || `Step ${index + 1}`)} · ${Number(step.durationMinutes) || 0} min</h3>${field('Teacher activities', step.teacherActivities)}${field('Learner activities', step.learnerActivities)}${field('Teaching and learning resources', step.teachingLearningResources)}${field('Assessment / observation', step.assessment)}</div>`)
  }
  addBlock(`${heading('Assessment as Learning')}${field('Learner reflection and peer feedback during learning', content.assessmentAsLearning)}`)
  addBlock(`${heading('Conclusion')}${field('Allocated duration', content.conclusionDurationMinutes ? `${content.conclusionDurationMinutes} minutes` : '—')}${field('Conclusion activity', content.conclusion)}${field('Assessment of Learning', content.assessmentOfLearning)}`)
  addBlock(`${heading('Summary Statement')}${field('Key learning takeaway', content.summaryStatement)}`)
  addBlock(`${heading('Extended Activities')}${field('Activities', content.extendedActivities)}`)
  const self = content.selfEvaluation || {}
  addBlock(`${heading('Reflection on the Lesson / Teacher Self-Remarks')}${field('Were the learning outcomes achieved?', self.outcomesAchieved)}${field('Which learners need additional support?', self.learnerDifficulties)}${field('Which activities/strategies were effective?', self.effectiveStrategies)}${field('Challenges and improvements for next lesson', self.improvements)}`)

  pageNodes.forEach((page, index) => { page.querySelector('.lesson-export-footer').textContent = `Lesson Plan · Page ${index + 1} of ${pageNodes.length}` })
  return { host, pageNodes }
}

const exportLessonPlan = async (plan, format) => {
  const { host, pageNodes } = createExportPages(plan)
  try {
    await document.fonts?.ready
    const canvases = []
    for (const page of pageNodes) {
      canvases.push(await html2canvas(page, { scale: 2.5, backgroundColor: '#ffffff', useCORS: true, logging: false, width: 794, height: 1123, windowWidth: 794 }))
    }
    const baseName = `lesson-plan-${plan.lessonDate || 'saved'}`
    if (format === 'pdf') {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
      canvases.forEach((canvas, index) => {
        if (index) pdf.addPage('a4', 'portrait')
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 210, 297, undefined, 'FAST')
      })
      pdf.save(`${baseName}.pdf`)
    } else {
      for (const [index, canvas] of canvases.entries()) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96))
        if (!blob) throw new Error('The JPG page could not be created. Try again or download the PDF.')
        downloadBlob(blob, `${baseName}-page-${index + 1}-of-${canvases.length}.jpg`)
        if (canvases.length > 1) await new Promise((resolve) => window.setTimeout(resolve, 250))
      }
    }
  } finally {
    host.remove()
  }
}

const LessonPlanDocument = ({ plan, onContentChange, onSave, onExportPdf, onExportJpg, saving, exporting, error, dirty }) => {
  const content = plan.content || {}
  const rawStages = content.lessonDevelopment || []
  const introductionStage = rawStages.find((stage) => /^(intro(duction)?)/i.test(stage.stage || ''))
  const conclusionStage = rawStages.find((stage) => /^(conclusion|closure)/i.test(stage.stage || ''))
  const developmentStages = rawStages.map((stage, index) => ({ stage, index })).filter(({ stage }) => !/^(intro(duction)?|conclusion|closure)/i.test(stage.stage || ''))
  const introductionDurationMinutes = Number(content.introductionDurationMinutes ?? introductionStage?.durationMinutes) || 0
  const conclusionDurationMinutes = Number(content.conclusionDurationMinutes ?? conclusionStage?.durationMinutes) || 0
  const update = (key, value) => onContentChange({ ...content, [key]: value })
  const list = (key, label) => (
    <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>{label}
      <textarea value={listText(content[key])} onChange={(event) => update(key, lines(event.target.value))} rows={3} className='mt-1 w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' />
    </label>
  )
  const updateStage = (index, key, value) => {
    const next = [...(content.lessonDevelopment || [])]
    next[index] = { ...next[index], [key]: value }
    update('lessonDevelopment', next)
  }
  const addStage = () => update('lessonDevelopment', [...rawStages, { stage: `Step ${developmentStages.length + 1}`, teacherActivities: '', learnerActivities: '', teachingLearningResources: '', assessment: '', durationMinutes: 1 }])
  const removeStage = (index) => update('lessonDevelopment', (content.lessonDevelopment || []).filter((_, itemIndex) => itemIndex !== index))
  const total = introductionDurationMinutes + conclusionDurationMinutes + developmentStages.reduce((sum, item) => sum + (Number(item.stage.durationMinutes) || 0), 0)

  return (
    <article className='space-y-5 rounded-[1.5rem_0.5rem_1.5rem_0.5rem] border border-slate-200/80 bg-white p-5 text-slate-900 shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528] dark:text-white sm:p-7'>
      <header className='border-b-2 border-slate-800 pb-4 text-center dark:border-white/30'>
        <p className='text-xs font-semibold uppercase tracking-widest text-blue-700 dark:text-blue-300'>Lesson Plan</p>
        <h2 className='mt-2 text-xl font-bold'>{plan.subject} — {plan.subStrand}</h2>
        <p className='mt-1 text-sm'>{plan.strand} · {plan.grade}</p>
      </header>
      <section>
        <h3 className='mb-2 font-bold'>Lesson Details</h3>
        <div className='grid gap-2 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-200/80 bg-slate-50/80 p-4 text-sm dark:border-white/10 dark:bg-white/[0.03] sm:grid-cols-2'>
          <label className='flex items-center gap-1'><b>School:</b><input value={content.schoolName || ''} onChange={(event) => update('schoolName', event.target.value)} placeholder='Enter school name' className='min-w-0 flex-1 border-b border-slate-400 bg-transparent px-1 outline-none focus:border-blue-500' /></label><p><b>Learning Area:</b> {plan.subject}</p>
          <p><b>Grade / Class:</b> {plan.grade}{plan.className ? ` · ${plan.className}` : ''}</p><p><b>Date:</b> {new Date(plan.lessonDate).toLocaleDateString()}</p>
          <p><b>Time:</b> {plan.startTime && plan.endTime ? `${plan.startTime}–${plan.endTime}` : 'Not specified'}</p><p><b>Duration:</b> {plan.durationMinutes} minutes</p>
          <label><b>Roll / Attendance:</b><input value={content.rollAttendance || ''} onChange={(event) => update('rollAttendance', event.target.value)} placeholder='Record attendance' className='ml-1 border-b border-slate-400 bg-transparent px-1 outline-none focus:border-blue-500' /></label>
        </div>
      </section>
      <section className='space-y-3'>
        <h3 className='font-bold'>Strand / Theme / Topic and Curriculum Information</h3>
        <p className='text-sm'><b>Strand:</b> {plan.strand} · <b>Sub-strand:</b> {plan.subStrand}</p>
        {list('specificLearningOutcomes', 'Specific Learning Outcomes')}
        <label className='block text-sm font-medium'>Key Inquiry Question<textarea value={content.keyInquiryQuestion || ''} onChange={(event) => update('keyInquiryQuestion', event.target.value)} rows={2} className='mt-1 w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label>
        {list('coreCompetencies', 'Core Competencies')}{list('values', 'Values')}{list('pcis', 'Pertinent and Contemporary Issues (PCIs)')}
      </section>
      {list('learningResources', 'Learning Resources')}
      <label className='block text-sm font-medium'>Organization of Learning<textarea value={content.organisation || ''} onChange={(event) => update('organisation', event.target.value)} rows={3} className='mt-1 w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label>
      <section className='grid gap-3 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-white/[0.025] sm:grid-cols-[minmax(0,1fr)_9rem]'><label className='block text-sm font-medium'>Introduction<textarea value={content.introduction || ''} onChange={(event) => update('introduction', event.target.value)} rows={3} className='mt-1 w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label><label className='text-sm font-medium'>Minutes<input type='number' min='1' max={plan.durationMinutes} value={introductionDurationMinutes || ''} onChange={(event) => update('introductionDurationMinutes', Number(event.target.value))} className='mt-1 w-full rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-blue-500 dark:border-white/15 dark:bg-[#101c31]' /></label></section>
      <section>
        <h3 className='mb-2 font-bold'>Lesson Development</h3>
        <div className='space-y-3'>{developmentStages.map(({ stage, index }, stepIndex) => <fieldset key={`${index}-${stage.stage}`} className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-white/[0.025]'>
          <legend className='px-1 text-sm font-semibold'>Step {stepIndex + 1}</legend>
          <div className='mb-2 flex flex-wrap items-center justify-end gap-2'><label className='text-sm'>Minutes <input type='number' min='1' max='480' value={stage.durationMinutes} onChange={(event) => updateStage(index, 'durationMinutes', Number(event.target.value))} className='w-20 rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border border-slate-300 bg-white px-2 py-2 outline-none focus:border-blue-500 dark:border-white/15 dark:bg-[#101c31]' /></label><button type='button' onClick={() => removeStage(index)} disabled={developmentStages.length <= 2} aria-label={`Remove step ${stepIndex + 1}`} className='rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border border-red-200 p-2 text-red-700 transition hover:bg-red-50 disabled:opacity-40 dark:border-red-900/50 dark:hover:bg-red-950/30'><Trash2 size={16} /></button></div>
          <div className='grid gap-3 sm:grid-cols-2'>{[['teacherActivities', 'Teacher activities'], ['learnerActivities', 'Learner activities'], ['teachingLearningResources', 'Teaching and learning resources'], ['assessment', 'Assessment / observation']].map(([key, label]) => <label key={key} className='text-sm font-medium'>{label}<textarea value={stage[key] || ''} onChange={(event) => updateStage(index, key, event.target.value)} rows={3} className='mt-1 w-full rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border border-slate-300 bg-white px-3 py-2 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:focus:ring-blue-900' /></label>)}</div>
        </fieldset>)}</div>
        <div className='mt-3 flex flex-wrap items-center justify-between gap-2'><button type='button' onClick={addStage} disabled={developmentStages.length >= 12} className='inline-flex items-center gap-1 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-200 bg-slate-50 px-3 py-2 text-sm transition hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]'><Plus size={16} />Add development step</button><p className={`rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border px-3 py-2 text-sm font-semibold ${total === plan.durationMinutes ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-900/60 dark:bg-green-950/30 dark:text-green-300' : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300'}`}>Allocated total: {total} / {plan.durationMinutes} minutes</p></div>
      </section>
      <section className='space-y-3 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-white/[0.025]'><h3 className='font-bold'>Assessment as Learning</h3><label className='block text-sm font-medium'>Learner reflection and peer feedback during learning<textarea value={content.assessmentAsLearning || ''} onChange={(event) => update('assessmentAsLearning', event.target.value)} rows={3} className='mt-1 w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label></section>
      <section className='grid gap-3 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-white/[0.025] sm:grid-cols-[minmax(0,1fr)_9rem]'><label className='block text-sm font-medium'>Conclusion<textarea value={content.conclusion || ''} onChange={(event) => update('conclusion', event.target.value)} rows={3} className='mt-1 w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label><label className='text-sm font-medium'>Minutes<input type='number' min='1' max={plan.durationMinutes} value={conclusionDurationMinutes || ''} onChange={(event) => update('conclusionDurationMinutes', Number(event.target.value))} className='mt-1 w-full rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-blue-500 dark:border-white/15 dark:bg-[#101c31]' /></label></section>
      <label className='block text-sm font-medium'>Assessment of Learning<textarea value={content.assessmentOfLearning || ''} onChange={(event) => update('assessmentOfLearning', event.target.value)} rows={3} className='mt-1 w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label>
      <section className='space-y-2 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-blue-200/80 bg-blue-50/70 p-4 dark:border-blue-400/20 dark:bg-blue-400/[0.06]'><h3 className='font-bold'>Summary Statement</h3><label className='block text-sm font-medium'>Key learning takeaway<textarea value={content.summaryStatement || ''} onChange={(event) => update('summaryStatement', event.target.value)} rows={2} className='mt-1 w-full rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label></section>
      {list('extendedActivities', 'Extended Activities')}
      <section className='space-y-3 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-white/[0.025]'><h3 className='font-bold'>Reflection on the Lesson / Teacher Self-Remarks · Editable after delivery</h3>{[['outcomesAchieved', 'Were the learning outcomes achieved?'], ['learnerDifficulties', 'Which learners need additional support?'], ['effectiveStrategies', 'Which activities or strategies were effective?'], ['improvements', 'Challenges and improvements for the next lesson']].map(([key, label]) => <label key={key} className='block text-sm font-medium'>{label}<textarea value={content.selfEvaluation?.[key] || ''} onChange={(event) => update('selfEvaluation', { ...content.selfEvaluation, [key]: event.target.value })} rows={2} className='mt-1 w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label>)}</section>
      {error && <p role='alert' className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'>{error}</p>}
      {dirty && <p className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300'>Unsaved edits: save before downloading so exports match the saved plan.</p>}
      <div className='flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-white/10'><button type='button' onClick={onSave} disabled={saving || total !== plan.durationMinutes} className='inline-flex items-center gap-2 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50'><Save size={16} />{saving ? 'Saving…' : 'Save edits'}</button><button type='button' onClick={onExportPdf} disabled={exporting || dirty} className='inline-flex items-center gap-2 rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]'><Download size={16} />Download PDF</button><button type='button' onClick={onExportJpg} disabled={exporting || dirty} className='inline-flex items-center gap-2 rounded-[0.95rem_0.3rem_0.95rem_0.3rem] border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]'><FileText size={16} />Download JPG page(s)</button>{exporting && <span role='status' className='self-center text-sm'>Preparing print-quality pages…</span>}</div>
      <p className='text-xs text-slate-500'>Exports are rendered from the saved structured lesson plan at high resolution. Multi-page plans download as individually numbered JPG pages.</p>
    </article>
  )
}

const AiLessonPlan = ({ language = 'English' }) => {
  const role = useSelector((state) => state.user.user?.role)
  const [classes, setClasses] = useState([])
  const [plans, setPlans] = useState([])
  const [grade, setGrade] = useState('')
  const [classId, setClassId] = useState('')
  const [subject, setSubject] = useState('')
  const [durationMinutes, setDurationMinutes] = useState('')
  const [lessonDate, setLessonDate] = useState(today())
  const [strand, setStrand] = useState('')
  const [subStrand, setSubStrand] = useState('')
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [filterClass, setFilterClass] = useState('')
  const [filterDate, setFilterDate] = useState('')

  useEffect(() => {
    let live = true
    Promise.all([api.get('/api/user/ai/lesson-plan-options'), api.get('/api/user/ai/lesson-plans')])
      .then(([optionData, planData]) => { if (live) { setClasses(optionData.data.classes || []); setPlans(planData.data.lessonPlans || []) } })
      .catch((err) => { if (live) setError(getErrorMessage(err)) })
    return () => { live = false }
  }, [])

  const grades = [...new Set(classes.map((item) => item.grade).filter((item) => item != null).map(String))].sort((a, b) => Number(a) - Number(b))
  const gradeClasses = classes.filter((item) => String(item.grade ?? '') === grade)
  const selectedClass = classes.find((item) => item.id === classId)
  const selectedCourse = selectedClass?.courses?.find((item) => item.name.toLowerCase() === subject.trim().toLowerCase())
  const filteredPlans = plans.filter((item) => {
    const queryMatch = `${item.subject} ${item.strand} ${item.subStrand}`.toLowerCase().includes(search.toLowerCase())
    const classMatch = !filterClass || item.classId === filterClass
    const dateMatch = !filterDate || String(item.lessonDate).slice(0, 10) === filterDate
    return queryMatch && classMatch && dateMatch
  })

  const changeGrade = (value) => { setGrade(value); setClassId(''); setSubject(''); setPlan(null); setDirty(false) }
  const changeClass = (value) => { setClassId(value); setSubject(''); setPlan(null); setDirty(false) }
  const generate = async (event) => {
    event.preventDefault(); setError('')
    if (!classId || !subject.trim() || !Number(durationMinutes) || !strand.trim() || !subStrand.trim()) return
    setBusy(true); setPlan(null); setDirty(false)
    try {
      const { data } = await api.post('/api/user/ai/lesson-plans', { classId, courseId: selectedCourse?.id || '', subject: subject.trim(), durationMinutes: Number(durationMinutes), lessonDate, strand: strand.trim(), subStrand: subStrand.trim(), language })
      setPlan(data.lessonPlan); setPlans((items) => [data.lessonPlan, ...items.filter((item) => item.id !== data.lessonPlan.id)])
    } catch (err) { setError(getErrorMessage(err)) } finally { setBusy(false) }
  }
  const save = async () => {
    if (!plan) return
    setError(''); setSaving(true)
    try { const { data } = await api.patch(`/api/user/ai/lesson-plans/${plan.id}`, { content: plan.content }); setPlan(data.lessonPlan); setPlans((items) => items.map((item) => item.id === plan.id ? data.lessonPlan : item)); setDirty(false) }
    catch (err) { setError(getErrorMessage(err)) } finally { setSaving(false) }
  }
  const selectPlan = (selected) => { setPlan(normalizePlanForTemplate(selected)); setDirty(false); setError('') }
  const exportAction = async (format) => {
    if (!plan || dirty) return
    setError(''); setExporting(true)
    try { await exportLessonPlan(plan, format) } catch (err) { setError(getErrorMessage(err) || 'The document export could not be created.') } finally { setExporting(false) }
  }

  if (role !== 'teacher') return null
  return <div className='min-h-0 flex-1 overflow-y-auto bg-surface-2/60 px-3 py-4 dark:bg-[#060d1a] sm:px-6 sm:py-5'><div className='mx-auto max-w-5xl space-y-4 sm:space-y-5'>
    <div><h2 className='text-lg font-bold text-slate-900 dark:text-white'>CBC Lesson Plan</h2><p className='mt-1 text-sm text-slate-500 dark:text-slate-400'>Choose a grade and class, add the lesson details, and enter the lesson duration in minutes.</p></div>
    <form onSubmit={generate} className='grid gap-4 rounded-[1.5rem_0.5rem_1.5rem_0.5rem] border border-slate-200/80 bg-white p-4 shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528] sm:grid-cols-2 sm:p-5'>
      <label className='flex flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200'>Grade<select required value={grade} onChange={(e) => changeGrade(e.target.value)} className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900'><option value=''>Select a grade…</option>{grades.map((item) => <option key={item} value={item}>Grade {item}</option>)}</select></label>
      <label className='flex flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200'>Class<select required value={classId} onChange={(e) => changeClass(e.target.value)} disabled={!grade} className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900'><option value=''>Select a class…</option>{gradeClasses.map((item) => <option key={item.id} value={item.id}>{item.name}{item.code ? ` (${item.code})` : ''}</option>)}</select></label>
      <label className='flex flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200'>Lesson date<input required type='date' value={lessonDate} onChange={(e) => setLessonDate(e.target.value)} className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900'/></label>
      <label className='flex flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200'>Learning Area (Subject)<input required list='lesson-plan-subjects' value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!classId} placeholder='Choose or type a subject…' className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900'/><datalist id='lesson-plan-subjects'>{(selectedClass?.courses || []).map((item) => <option key={item.id} value={item.name}>{item.code}</option>)}</datalist></label>
      <label className='flex flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200'>Lesson duration (minutes)<input required type='number' min='1' max='480' step='1' value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} placeholder='e.g. 40' className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900'/></label>
      <label className='flex flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200'>Strand<input required maxLength={160} value={strand} onChange={(e) => setStrand(e.target.value)} placeholder='Enter the strand from your curriculum materials' className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label>
      <label className='flex flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200'>Sub-strand<input required maxLength={160} value={subStrand} onChange={(e) => setSubStrand(e.target.value)} placeholder='Enter the sub-strand from your curriculum materials' className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /></label>
      {classId && <div className='sm:col-span-2 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-blue-200/80 bg-blue-50/80 p-3 text-sm text-blue-950 dark:border-blue-400/20 dark:bg-blue-400/10 dark:text-blue-100'><b>Lesson summary:</b> {selectedClass?.name} · {subject || 'Subject not entered'} · {strand || 'Strand not entered'} / {subStrand || 'Sub-strand not entered'} · <b>{durationMinutes || 0} minutes</b></div>}
      {error && <p className='sm:col-span-2 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300' role='alert'>{error}</p>}
      <button type='submit' disabled={!classId || !subject.trim() || !Number(durationMinutes) || Number(durationMinutes) > 480 || !strand.trim() || !subStrand.trim() || busy} className='inline-flex h-11 items-center justify-center gap-2 rounded-[1.1rem_0.35rem_1.1rem_0.35rem] bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2'><Sparkles size={16} />{busy ? <><LoaderCircle size={16} className='animate-spin' />Generating…</> : 'Generate Lesson Plan'}</button>
    </form>
    {plans.length > 0 && <section className='space-y-3 rounded-[1.5rem_0.5rem_1.5rem_0.5rem] border border-slate-200/80 bg-white p-4 shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528] sm:p-5'><h3 className='font-semibold text-slate-900 dark:text-white'>Saved lesson plans</h3><div className='grid gap-3 sm:grid-cols-3'><input aria-label='Search saved lesson plans by subject or strand' value={search} onChange={(e) => setSearch(e.target.value)} placeholder='Search subject or strand' className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#101c31] dark:text-white dark:focus:ring-blue-900' /><select aria-label='Filter saved plans by class' value={filterClass} onChange={(e) => setFilterClass(e.target.value)} className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 dark:border-white/15 dark:bg-[#101c31] dark:text-white'><option value=''>All classes</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><input aria-label='Filter saved plans by date' type='date' value={filterDate} onChange={(e) => setFilterDate(e.target.value)} className='rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 dark:border-white/15 dark:bg-[#101c31] dark:text-white' /></div><select value={plan?.id || ''} onChange={(e) => selectPlan(filteredPlans.find((item) => item.id === e.target.value) || null)} className='w-full rounded-[1.1rem_0.35rem_1.1rem_0.35rem] border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 dark:border-white/15 dark:bg-[#101c31] dark:text-white'><option value=''>Choose a saved plan…</option>{filteredPlans.map((item) => <option key={item.id} value={item.id}>{item.subject} · {item.strand} / {item.subStrand} · {new Date(item.lessonDate).toLocaleDateString()}</option>)}</select></section>}
    {plan && <LessonPlanDocument plan={plan} onContentChange={(content) => { setPlan((prev) => ({ ...prev, content })); setDirty(true) }} onSave={save} onExportPdf={() => exportAction('pdf')} onExportJpg={() => exportAction('jpg')} saving={saving} exporting={exporting} dirty={dirty} error={error} />}
  </div></div>
}

export default AiLessonPlan
