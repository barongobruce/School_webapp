import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { RotateCcw, Search, Trash2, Clock3 } from 'lucide-react'
import { getRecycleBin, restoreTeacherRecord, permanentlyDeleteTeacherRecord } from '../../../lib/recycleBin.requests'

const RecycleBin = () => {
  const [items, setItems] = useState([]); const [search, setSearch] = useState(''); const [error, setError] = useState('')
  const load = async () => { try { setItems(await getRecycleBin(search)); setError('') } catch (e) { setError(e.message || 'Could not load recycle bin.') } }
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [search])
  const act = async (fn, item) => { if (fn === permanentlyDeleteTeacherRecord && !window.confirm('Permanently delete this item? This cannot be undone.')) return; await fn(item.type, item._id); await load() }
  return <main className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-6'>
    <div className='mx-auto max-w-5xl'>
      <header className='mb-5'><p className='text-xs font-semibold uppercase tracking-widest text-blue-500'>Teacher tools</p><h1 className='mt-1 text-2xl font-bold text-gray-900 dark:text-white'>Recycle Bin</h1><p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>Deleted lessons, homework, exams, and report book groups stay here for 90 days.</p></header>
      <label className='mb-4 flex items-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#152238]'><Search className='size-4 text-gray-400'/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder='Search deleted items…' className='min-w-0 flex-1 bg-transparent text-sm outline-none'/></label>
      {error && <p role='alert' className='mb-3 text-sm text-rose-600'>{error}</p>}
      <div className='space-y-2'>{items.map(item=><article key={`${item.type}-${item._id}`} className='flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-[#152238]'><div className='min-w-0 flex-1'><span className='text-[10px] font-semibold uppercase tracking-wider text-blue-500'>{item.label}</span><h2 className='truncate text-sm font-semibold text-gray-900 dark:text-white'>{item.title || 'Untitled'}</h2><p className='text-xs text-gray-500'>{item.class?.className || item.subject || 'School record'} · deleted {new Date(item.deletedAt).toLocaleDateString()}</p></div><span className='inline-flex items-center gap-1 text-xs text-amber-600'><Clock3 className='size-3.5'/>90 day limit</span><button onClick={()=>act(restoreTeacherRecord,item)} className='inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white'><RotateCcw className='size-3.5'/>Restore</button><button onClick={()=>act(permanentlyDeleteTeacherRecord,item)} className='inline-flex items-center gap-1 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'><Trash2 className='size-3.5'/>Delete forever</button></article>)}</div>
      {!error && !items.length && <p className='rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500'>Your recycle bin is empty.</p>}
    </div>
  </main>
}
export default RecycleBin
