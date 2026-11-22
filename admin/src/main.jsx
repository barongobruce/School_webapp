import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { ThemeProvider } from 'next-themes'
import './index.css'
import App from './App.jsx'
import { store } from './store/store.js'
import { createBrowserRouter, Outlet, RouterProvider } from 'react-router-dom'
import ErrorPage from './pages/ErrorPage.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import GuestRoute from './components/GuestRoute.jsx'

const lazyRoute = (importPage) => async () => {
  const page = await importPage()
  return { Component: page.default }
}

const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <App />
      </ProtectedRoute>
    ),
    errorElement: <ErrorPage />,
    children: [
      {index: true, lazy: lazyRoute(() => import('./pages/dashboard/Dashboard.jsx'))},
      {path: 'complaints', lazy: lazyRoute(() => import('./pages/complaints/Complaints.jsx'))},
      {path: 'complaints/:id', lazy: lazyRoute(() => import('./pages/complaints/ComplaintDetails.jsx'))},
      {path: 'students', lazy: lazyRoute(() => import('./pages/students/Students.jsx'))},
      {path: 'students/:id', lazy: lazyRoute(() => import('./pages/students/StudentDetails.jsx'))},
      {path: 'teachers', lazy: lazyRoute(() => import('./pages/teachers/Teachers.jsx'))},
      {path: 'teachers/:id', lazy: lazyRoute(() => import('./pages/teachers/TeacherDetails.jsx'))},
      {path: 'guardians', lazy: lazyRoute(() => import('./pages/guardians/Guardians.jsx'))},
      {path: 'guardians/:id', lazy: lazyRoute(() => import('./pages/guardians/GuardianDetails.jsx'))},
      {path: 'classes', lazy: lazyRoute(() => import('./pages/classes/Classes.jsx'))},
      {path: 'classes/:id', lazy: lazyRoute(() => import('./pages/classes/ClassDetails.jsx'))},
      {path: 'timetable', lazy: lazyRoute(() => import('./pages/timetable/Timetable.jsx'))},
      {path: 'cbo-lab', lazy: lazyRoute(() => import('./pages/cboLab/CboLab.jsx'))},
      {path: 'payments', lazy: lazyRoute(() => import('./pages/fees/Fees.jsx'))},
      {path: 'payments/:id', lazy: lazyRoute(() => import('./pages/fees/PaymentDetails.jsx'))},
      {path: 'announcements', lazy: lazyRoute(() => import('./pages/announcements/Announcements.jsx'))},
      {path: 'announcements/:id', lazy: lazyRoute(() => import('./pages/announcements/AnnouncementDetails.jsx'))},
      {path: 'messages', lazy: lazyRoute(() => import('./pages/messages/Messages.jsx'))},
      {path: 'profile', lazy: lazyRoute(() => import('./pages/profile/Profile.jsx'))},
      {path: 'courses', lazy: lazyRoute(() => import('./pages/courses/Courses.jsx'))},
      {path: 'courses/:id', lazy: lazyRoute(() => import('./pages/courses/CourseDetails.jsx'))},
    ]
  },
  {
    path: '/login',
    element: <GuestRoute><Outlet /></GuestRoute>,
    children: [{ index: true, lazy: lazyRoute(() => import('./pages/login/Login.jsx')) }],
  },
])

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <RouterProvider router={router} />
      </ThemeProvider>
    </Provider>
  </StrictMode>,
)
