import { api, getErrorMessage } from './api'

const request = async (promise) => {
  try { const { data } = await promise; return data } catch (error) { throw new Error(getErrorMessage(error), { cause: error }) }
}
export const getLibraryCatalog = (params = {}) => request(api.get('/api/library/catalog', { params }))
export const getLibraryDashboard = () => request(api.get('/api/library/dashboard'))
export const getLibraryClasses = (params = {}) => request(api.get('/api/library/classes', { params }))
export const getLibraryInventory = (params = {}) => request(api.get('/api/library/inventory', { params }))
export const createLibraryBook = (payload) => request(api.post('/api/library/books', payload))
export const updateLibraryBook = (id, payload) => request(api.patch(`/api/library/books/${id}`, payload))
export const addLibraryCopies = (id, payload) => request(api.post(`/api/library/books/${id}/copies`, payload))
export const updateLibraryCopy = (id, payload) => request(api.patch(`/api/library/copies/${id}`, payload))
export const searchLibraryBorrowers = (q) => request(api.get('/api/library/borrowers/search', { params: { q } }))
export const getLibraryBorrowers = (params = {}) => request(api.get('/api/library/borrowers', { params }))
export const issueLibraryBook = (payload) => request(api.post('/api/library/borrowings/issue', payload))
export const getActiveLibraryBorrowing = (code) => request(api.get(`/api/library/borrowings/active/${encodeURIComponent(code)}`))
export const returnLibraryBook = (payload) => request(api.post('/api/library/borrowings/return', payload))
export const getLibraryBorrowings = (params = {}) => request(api.get('/api/library/borrowings', { params }))
export const getMyLibraryBorrowings = (params = {}) => request(api.get('/api/library/me/borrowings', { params }))
export const getMyLibraryNotifications = () => request(api.get('/api/library/me/notifications'))
export const sendLibraryReminders = () => request(api.post('/api/library/reminders/send'))
export const getLibraryAudit = (params = {}) => request(api.get('/api/library/audit', { params }))
export const correctLibraryBorrowing = (id, payload) => request(api.patch(`/api/library/borrowings/${id}/correction`, payload))
