import { api } from './api'
export const getRecycleBin = async (search = '') => (await api.get('/api/teacher/recycle-bin', { params: { search } })).data.items || []
export const trashTeacherRecord = async (type, id) => (await api.delete(`/api/teacher/recycle-bin/${type}/${id}`)).data
export const restoreTeacherRecord = async (type, id) => (await api.patch(`/api/teacher/recycle-bin/${type}/${id}/restore`)).data
export const permanentlyDeleteTeacherRecord = async (type, id) => (await api.delete(`/api/teacher/recycle-bin/${type}/${id}`, { params: { permanent: 'true' } })).data
