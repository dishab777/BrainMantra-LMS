import { Link } from 'react-router-dom'

export default function LmsCourseNavigation({ courseId, active = 'overview' }) {
  const base = `/teacher/lms/courses/${courseId}`
  const items = [
    ['overview', 'Overview', base], ['students', 'Students', `${base}/students`], ['content', 'Content', `${base}?section=content`], ['assessments', 'Assessments', `${base}?section=assessments`], ['questions', 'Question Bank', `${base}/questions`], ['submissions', 'Submissions', `${base}/submissions`], ['gradebook', 'Gradebook', `/teacher/lms/gradebook?course=${courseId}`], ['performance', 'Performance', `${base}/performance`], ['announcements', 'Announcements', `/teacher/lms/workspace?course=${courseId}`], ['calendar', 'Calendar', `/teacher/lms/calendar?course=${courseId}`], ['reports', 'Reports', `${base}?section=reports`],
  ]
  return <nav aria-label="Course workspace navigation" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '18px 0' }}>{items.map(([id, label, to]) => <Link className={`btn btn-sm ${active === id ? '' : 'btn-ghost'}`} aria-current={active === id ? 'page' : undefined} to={to} key={id}>{label}</Link>)}</nav>
}
