import { Navigate } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { isAuthenticated } from '../lib/auth'

const GuestRoute = ({ children }) => {
  const role = useSelector((state) => state.user.user?.role)
  if (isAuthenticated()) {
    return <Navigate to={role === 'librarian' ? '/dashboard/library' : '/dashboard'} replace />
  }

  return children
}

export default GuestRoute
