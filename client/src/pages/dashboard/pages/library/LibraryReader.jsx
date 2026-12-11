import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { ArrowLeft, ArrowRight, BookOpen, Clock3, Search } from 'lucide-react'
import { getLibraryCatalog, getLibraryClasses, getMyLibraryBorrowings } from '../../../../lib/library.requests'

const card = { borderRadius: '1.6rem 0.45rem 1.6rem 0.45rem' }
const chip = { borderRadius: '0.85rem 0.25rem 0.85rem 0.25rem' }
const surface = 'border border-gray-200/70 bg-white shadow-[var(--shadow-soft)] dark:border-white/10 dark:bg-[#0c1528]'
const field = 'w-full border border-gray-200 bg-white px-3 py-2.5 text-[13px] text-gray-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-[#091326] dark:text-white'
const button = 'inline-flex items-center justify-center gap-2 bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-blue-500'
const dt = (value, options = { dateStyle: 'medium' }) => value ? new Date(value).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', ...options }) : '—'

function Panel({ title, children, action }) {
  return <section className={`${surface} p-4 sm:p-5`} style={card}><header className='mb-4 flex items-center justify-between gap-3'><h2 className='text-sm font-semibold'>{title}</h2>{action}</header>{children}</section>
}

function Status({ value }) {
  const status = value
  return <span className={`px-2 py-1 text-[10px] font-semibold capitalize ${status === 'overdue' ? 'bg-rose-100 text-rose-800' : status === 'returned' ? 'bg-emerald-100 text-emerald-800' : status === 'borrowed' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'}`} style={chip}>{status}</span>
}

export default function LibraryReader({ borrower }) {
  const user = useSelector((state) => state.user.user)
  const [view, setView] = useState('home')
  const [query, setQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [page, setPage] = useState(1)
  const [books, setBooks] = useState(null)
  const [mine, setMine] = useState(null)
  const [classes, setClasses] = useState([])
  const [classId, setClassId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (view === 'catalog') getLibraryClasses({ page: 1, limit: 100 }).then((result) => setClasses(result.classes || [])).catch(() => {})
  }, [view])

  useEffect(() => {
    if (view !== 'catalog' || !submittedQuery.trim()) return undefined
    let live = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set the loading indicator before the async catalog request.
    setLoading(true)
    setError('')
    getLibraryCatalog({ q: submittedQuery, page, limit: 12, classId: classId || undefined })
      .then((result) => live && setBooks(result))
      .catch((requestError) => live && setError(requestError.message || 'Could not search the catalog.'))
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [view, submittedQuery, page, classId])

  useEffect(() => {
    if (!borrower || view !== 'history') return undefined
    let live = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set the loading indicator before the async history request.
    setLoading(true)
    setError('')
    getMyLibraryBorrowings({ page: 1, limit: 50 })
      .then((result) => live && setMine(result))
      .catch((requestError) => live && setError(requestError.message || 'Could not load borrowing history.'))
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [borrower, view])

  const back = () => {
    setView('home')
    setError('')
  }

  return <div className='flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-4 sm:px-5'>
    <header className='brand-gradient p-5 text-white' style={card}>
      <small className='uppercase tracking-widest text-white/70'>School library</small>
      <h1 className='mt-1 text-2xl font-bold'>Library</h1>
      <p className='text-xs text-white/75'>Welcome, {user?.firstName || 'reader'} · find books or check your loans</p>
    </header>

    {view === 'home' ? <div className='grid gap-4 md:grid-cols-2'>
      <button type='button' onClick={() => { setView('catalog'); setError('') }} className={`${surface} group flex min-h-40 items-start gap-4 p-5 text-left transition hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-500/[.05]`} style={card}>
        <span className='grid size-11 shrink-0 place-items-center bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300' style={chip}><Search size={20} /></span>
        <span><span className='block text-base font-semibold text-gray-900 dark:text-white'>Search Catalog</span><span className='mt-1 block text-xs leading-relaxed text-gray-500 dark:text-gray-400'>Search school library books by title or author. The book list appears after you search.</span><span className='mt-4 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300'>Open catalog <ArrowRight size={14} /></span></span>
      </button>
      {borrower ? <button type='button' onClick={() => { setView('history'); setError('') }} className={`${surface} group flex min-h-40 items-start gap-4 p-5 text-left transition hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-500/[.05]`} style={card}>
        <span className='grid size-11 shrink-0 place-items-center bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' style={chip}><Clock3 size={20} /></span>
        <span><span className='block text-base font-semibold text-gray-900 dark:text-white'>My Borrowing History</span><span className='mt-1 block text-xs leading-relaxed text-gray-500 dark:text-gray-400'>See books you have borrowed, due dates, returns and library notices.</span><span className='mt-4 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300'>View history <ArrowRight size={14} /></span></span>
      </button> : null}
    </div> : <>
      <button type='button' onClick={back} className='flex w-fit items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300'><ArrowLeft size={14} /> Back to Library</button>
      {error ? <div role='alert' className='border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200' style={chip}>{error}</div> : null}
      {view === 'catalog' ? <Panel title='Search Catalog'>
        <form onSubmit={(event) => { event.preventDefault(); setPage(1); setBooks(null); setSubmittedQuery(query.trim()) }} className='grid gap-2 sm:grid-cols-[minmax(0,1fr)_200px_auto]'>
          <input className={field} style={chip} placeholder='Enter a book title or author' aria-label='Search by book title or author' value={query} onChange={(event) => setQuery(event.target.value)} />
          <select className={field} style={chip} value={classId} onChange={(event) => setClassId(event.target.value)}><option value=''>All classes / forms</option>{classes.map((item) => <option key={item._id} value={item._id}>{item.className}</option>)}</select>
          <button className={button} style={chip} type='submit'><Search size={14} /> Search</button>
        </form>
        {!submittedQuery.trim() ? <p className='py-8 text-center text-xs text-gray-500'>Enter a title or author, then select Search to see matching books.</p> : loading ? <p role='status' className='py-8 text-center text-xs text-gray-500'>Searching the catalog…</p> : <>
          <div className='mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3'>{(books?.books || []).map((book) => <article key={book._id} className={`${surface} p-4`} style={chip}><BookOpen size={18} className='mb-2 text-blue-700' /><h3 className='text-sm font-semibold'>{book.title}</h3><p className='text-[11px] text-gray-500'>{(book.authors || []).join(', ') || 'Author not recorded'}{book.subject ? ` · ${book.subject}` : ''}</p><div className='mt-3 flex justify-between border-t pt-2 text-xs'><span>Available copies</span><b>{book.copies?.available ?? 0}</b></div></article>)}</div>
          {!books?.books?.length ? <p className='py-8 text-center text-xs text-gray-500'>No matching books found. Try a different title or author.</p> : null}
          <div className='mt-3 flex justify-between text-xs'><span>{books?.total || 0} titles · Page {page}/{Math.max(books?.totalPages || 1, 1)}</span><div className='flex gap-3'><button aria-label='Previous page' disabled={page <= 1} onClick={() => setPage(page - 1)}><ArrowLeft size={14} /></button><button aria-label='Next page' disabled={page >= (books?.totalPages || 1)} onClick={() => setPage(page + 1)}><ArrowRight size={14} /></button></div></div>
        </>}
      </Panel> : null}
      {view === 'history' ? <Panel title='My Borrowing History'>
        {loading ? <p role='status' className='py-6 text-center text-xs text-gray-500'>Loading your borrowing history…</p> : <>
          {(mine?.borrowings || []).map((item) => <div key={item._id} className='mb-2 flex flex-wrap justify-between gap-2 bg-gray-50 p-3 text-xs dark:bg-white/[.03]' style={chip}><span><b>{item.bookTitleAtIssue}</b><small className='block'>{item.copyCodeAtIssue} · Issued {dt(item.issuedAt)} · Due {dt(item.dueAt)}{item.returnedAt ? ` · Returned ${dt(item.returnedAt)}` : ''}</small></span><Status value={item.status === 'borrowed' && new Date(item.dueAt) < new Date() ? 'overdue' : item.status} /></div>)}
          <div className='mt-3 border-t pt-2'>{(mine?.notifications || []).map((notice) => <p key={notice._id} className={notice.kind === 'replacement_required' ? 'my-2 border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-100' : 'py-1 text-[11px]'} style={notice.kind === 'replacement_required' ? chip : undefined}><b>{notice.title}</b> · {notice.message} · {dt(notice.sentAt)}</p>)}</div>
          {!mine?.borrowings?.length ? <p className='py-6 text-center text-xs text-gray-500'>No borrowing history yet.</p> : null}
        </>}
      </Panel> : null}
    </>}
  </div>
}
