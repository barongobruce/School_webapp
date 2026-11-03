import React, { useState } from 'react'
import SearchExam from './components/SearchExam'
import ExamList from './components/ExamList'

const Exams = () => {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [refreshKey, setRefreshKey] = useState(0)
  const [createdSitting, setCreatedSitting] = useState('')

  const handleExamCreated = (createdItem) => {
    if (createdItem?.title && createdItem?._id) setCreatedSitting(createdItem.title)
    setRefreshKey((key) => key + 1)
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
      <SearchExam
        onSearch={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        onExamCreated={handleExamCreated}
        refreshKey={refreshKey}
      />
      {createdSitting ? <div role='status' className='mx-3 mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 sm:mx-4 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300'>Report-book group “{createdSitting}” is saved. Use <b>Add subject exam</b> in the group card below to connect its subjects.<button type='button' aria-label='Dismiss confirmation' onClick={() => setCreatedSitting('')} className='ml-3 font-semibold'>Dismiss</button></div> : null}
      <ExamList
        search={search}
        statusFilter={statusFilter}
        refreshKey={refreshKey}
      />
    </div>
  )
}

export default Exams
