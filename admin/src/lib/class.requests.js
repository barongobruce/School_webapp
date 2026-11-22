import { api, getErrorMessage } from './api'
const cleanNamePart = (value) => {
  if (typeof value !== 'string') return ''
  const cleaned = value.trim()
  return cleaned && !['undefined', 'null'].includes(cleaned.toLowerCase())
    ? cleaned
    : ''
}

const normalizeClassPerson = (person) => {
  if (!person || typeof person !== 'object') return person

  const nestedUser = person.user && typeof person.user === 'object' ? person.user : {}
  const nameObject = person.name && typeof person.name === 'object' ? person.name : {}
  const firstName =
    cleanNamePart(nestedUser.firstName) ||
    cleanNamePart(person.firstName) ||
    cleanNamePart(nameObject.firstName)
  const lastName =
    cleanNamePart(nestedUser.lastName) ||
    cleanNamePart(person.lastName) ||
    cleanNamePart(nameObject.lastName)
  const email = cleanNamePart(nestedUser.email) || cleanNamePart(person.email)

  return {
    ...person,
    firstName,
    lastName,
    email,
    user: { ...nestedUser, firstName, lastName, email },
  }
}

const normalizeClassDetails = (classItem) => {
  if (!classItem || typeof classItem !== 'object') return classItem
  return {
    ...classItem,
    teachers: Array.isArray(classItem.teachers)
      ? classItem.teachers.map(normalizeClassPerson)
      : [],
    students: Array.isArray(classItem.students)
      ? classItem.students.map(normalizeClassPerson)
      : [],
    classTeacher: normalizeClassPerson(classItem.classTeacher),
  }
}

export const getClasses = async ({ search = '', isActive } = {}) => {
  try {
    const params = {}
    if (search) params.search = search
    if (isActive === true || isActive === false) params.isActive = String(isActive)

    const { data } = await api.get('/api/admin/classes', {
      params: Object.keys(params).length ? params : undefined,
    })
    return data
  } catch (error) {
    throw new Error(getErrorMessage(error), { cause: error })
  }
}

export const getClassById = async (id) => {
  try {
    const { data } = await api.get(`/api/admin/classes/${id}`)
    return { ...data, class: normalizeClassDetails(data.class) }
  } catch (error) {
    throw new Error(getErrorMessage(error), { cause: error })
  }
}
export const addClass = async (classData) => {
  try {
    const { data } = await api.post('/api/admin/classes', classData)
    return data
  } catch (error) {
    throw new Error(getErrorMessage(error), { cause: error })
  }
}

export const updateClass = async (id, classData) => {
  try {
    const { data } = await api.patch(`/api/admin/classes/${id}`, classData)
    return data
  } catch (error) {
    throw new Error(getErrorMessage(error), { cause: error })
  }
}
