import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { Analytics } from '@vercel/analytics/react'
import { AuthProvider, useAuth } from './context/AuthContext'
import ThemeToggle from './components/ThemeToggle'

// Student pages
import LoginPage           from './pages/LoginPage'
import WelcomePage         from './pages/WelcomePage'
import ChallengePage       from './pages/ChallengePage'
import CoursesPage         from './pages/CoursesPage'
import SectionListPage     from './pages/SectionListPage'
import SectionAttemptPage  from './pages/SectionAttemptPage'
import PerformanceReportPage from './pages/PerformanceReportPage'
import LeaderboardPage     from './pages/LeaderboardPage'
import NotFoundPage        from './pages/NotFoundPage'
import StudentProfilePage  from './pages/StudentProfilePage'

import MaintenancePage     from './pages/MaintenancePage'

// Staff pages
import AdminLogin          from './pages/AdminLogin'
import AdminDashboard      from './pages/AdminDashboard'
import TeacherLogin        from './pages/TeacherLogin'
import TeacherDashboard    from './pages/TeacherDashboard'
import LmsDashboard        from './pages/LmsDashboard'
import LmsCoursePage       from './pages/LmsCoursePage'
import LmsLessonPage       from './pages/LmsLessonPage'
import LmsTeacherDashboard from './pages/LmsTeacherDashboard'
import LmsAssessmentsPage from './pages/LmsAssessmentsPage'
import LmsAttemptPage from './pages/LmsAttemptPage'
import LmsResultsPage from './pages/LmsResultsPage'
import LmsProgressPage from './pages/LmsProgressPage'
import LmsUpdatesPage from './pages/LmsUpdatesPage'
import LmsTeacherWorkspace from './pages/LmsTeacherWorkspace'
import LmsGradebookPage from './pages/LmsGradebookPage'
import LmsTeacherCalendarPage from './pages/LmsTeacherCalendarPage'
import LmsAttemptGradingPage from './pages/LmsAttemptGradingPage'
import LmsCourseManagementPage from './pages/LmsCourseManagementPage'
import LmsCoursePerformancePage from './pages/LmsCoursePerformancePage'
import LmsCourseSubmissionsPage from './pages/LmsCourseSubmissionsPage'
import LmsCourseQuestionBankPage from './pages/LmsCourseQuestionBankPage'
import LmsTeacherCourseWorkspacePage from './pages/LmsTeacherCourseWorkspacePage'

// Set to true to display the Maintenance Screen to students
export const MAINTENANCE_MODE = false

function ProtectedRoute({ children }) {
  const { student, loading } = useAuth()
  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
      </div>
    )
  }
  if (!student) return <Navigate to="/" replace />
  return children
}

function AppRoutes() {
  if (MAINTENANCE_MODE) {
    return (
      <Routes>
        {/* Allow Admin access during maintenance if needed */}
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
        {/* All other routes show the Maintenance Page */}
        <Route path="*" element={<MaintenancePage />} />
      </Routes>
    )
  }

  return (
    <Routes>
      {/* Student */}
      <Route path="/"           element={<LoginPage />} />
      <Route path="/welcome"    element={<ProtectedRoute><WelcomePage /></ProtectedRoute>} />
      <Route path="/challenge"  element={<ProtectedRoute><ChallengePage /></ProtectedRoute>} />
      <Route path="/courses"    element={<ProtectedRoute><CoursesPage /></ProtectedRoute>} />

      {/* Day → Section List → Section Attempt → Report */}
      <Route path="/challenge/day/:dayNumber/sections"                    element={<ProtectedRoute><SectionListPage /></ProtectedRoute>} />
      <Route path="/challenge/day/:dayNumber/sections/:section"            element={<ProtectedRoute><SectionAttemptPage /></ProtectedRoute>} />
      <Route path="/challenge/day/:dayNumber/report"                       element={<ProtectedRoute><PerformanceReportPage /></ProtectedRoute>} />

      <Route path="/leaderboard" element={<ProtectedRoute><LeaderboardPage /></ProtectedRoute>} />
      <Route path="/profile"     element={<ProtectedRoute><StudentProfilePage /></ProtectedRoute>} />
      <Route path="/lms" element={<ProtectedRoute><LmsDashboard /></ProtectedRoute>} />
      <Route path="/lms/courses/:assignmentId" element={<ProtectedRoute><LmsCoursePage /></ProtectedRoute>} />
      <Route path="/lms/lessons/:lessonId" element={<ProtectedRoute><LmsLessonPage /></ProtectedRoute>} />
      <Route path="/lms/assessments" element={<ProtectedRoute><LmsAssessmentsPage /></ProtectedRoute>} />
      <Route path="/lms/attempts/:id" element={<ProtectedRoute><LmsAttemptPage /></ProtectedRoute>} />
      <Route path="/lms/results" element={<ProtectedRoute><LmsResultsPage /></ProtectedRoute>} />
      <Route path="/lms/progress" element={<ProtectedRoute><LmsProgressPage /></ProtectedRoute>} />
      <Route path="/lms/updates" element={<ProtectedRoute><LmsUpdatesPage /></ProtectedRoute>} />

      {/* Admin */}
      <Route path="/admin"           element={<Navigate to="/" replace />} />
      <Route path="/admin/dashboard" element={<AdminDashboard />} />
      <Route path="/admin/lms/courses" element={<LmsCourseManagementPage role="admin" />} />
      <Route path="/admin/lms/courses/:courseId/students" element={<LmsCourseManagementPage role="admin" />} />
      <Route path="/admin/lms/courses/:courseId/performance" element={<LmsCoursePerformancePage role="admin" />} />
      <Route path="/admin/lms/courses/:courseId/submissions" element={<LmsCourseSubmissionsPage role="admin" />} />
      <Route path="/admin/lms/courses/:courseId/questions" element={<LmsCourseQuestionBankPage role="admin" />} />

      {/* Teacher */}
      <Route path="/teacher"           element={<Navigate to="/" replace />} />
      <Route path="/teacher/dashboard" element={<TeacherDashboard />} />
      <Route path="/teacher/lms" element={<LmsTeacherDashboard />} />
      <Route path="/teacher/lms/courses" element={<LmsCourseManagementPage />} />
      <Route path="/teacher/lms/courses/:courseId" element={<LmsTeacherCourseWorkspacePage />} />
      <Route path="/teacher/lms/courses/:courseId/students" element={<LmsCourseManagementPage />} />
      <Route path="/teacher/lms/courses/:courseId/performance" element={<LmsCoursePerformancePage />} />
      <Route path="/teacher/lms/courses/:courseId/submissions" element={<LmsCourseSubmissionsPage />} />
      <Route path="/teacher/lms/courses/:courseId/questions" element={<LmsCourseQuestionBankPage />} />
      <Route path="/teacher/lms/workspace" element={<LmsTeacherWorkspace />} />
      <Route path="/teacher/lms/gradebook" element={<LmsGradebookPage />} />
      <Route path="/teacher/lms/calendar" element={<LmsTeacherCalendarPage />} />
      <Route path="/teacher/lms/attempts/:id" element={<LmsAttemptGradingPage />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster
          position="top-center"
          toastOptions={{
            style: {
              fontFamily: 'var(--font-body)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            },
            success: { iconTheme: { primary: '#10b981', secondary: '#fff' } },
            error:   { iconTheme: { primary: '#ef4444', secondary: '#fff' } },
          }}
        />
        {/* Global Premium Ambient Background Orbs */}
        <div className="orb orb-orange" style={{ top: '-15%', left: '-15%', width: '600px', height: '600px', opacity: 0.25 }} />
        <div className="orb orb-violet" style={{ bottom: '-10%', right: '-10%', width: '500px', height: '500px', opacity: 0.2 }} />
        <div className="orb orb-teal" style={{ top: '35%', left: '75%', width: '450px', height: '450px', opacity: 0.15 }} />
        
        <AppRoutes />
        <ThemeToggle />
        <Analytics />
      </AuthProvider>
    </BrowserRouter>
  )
}

