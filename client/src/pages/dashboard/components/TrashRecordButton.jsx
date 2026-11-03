import React from 'react'
import { useSelector } from 'react-redux'
import { Trash2 } from 'lucide-react'
import { trashTeacherRecord } from '../../../lib/recycleBin.requests'
export default function TrashRecordButton({ type, id, onDone, canDelete = true }) {
  const role = useSelector(s => s.user.user?.role)
  if (role !== 'teacher' || !canDelete) return null
  return <button type='button' title='Move to Recycle Bin' aria-label='Move to Recycle Bin' onClick={async e => { e.preventDefault(); e.stopPropagation(); if (!window.confirm('Are you sure you want to move this item to the Recycle Bin?')) return; try { await trashTeacherRecord(type,id); onDone?.() } catch (err) { window.alert(err.message || 'Could not delete this record.') } }} className='inline-flex items-center gap-1 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20'><Trash2 className='size-3.5'/>Recycle</button>
}
