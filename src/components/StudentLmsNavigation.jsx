import { Link } from 'react-router-dom'

const links = [
  ['dashboard', '/lms', 'Dashboard'],
  ['assessments', '/lms/assessments', 'Assessments'],
  ['results', '/lms/results', 'Results'],
  ['progress', '/lms/progress', 'My progress'],
  ['updates', '/lms/updates', 'Updates & calendar']
]

export default function StudentLmsNavigation({ active }) {
  return <nav aria-label="Student LMS navigation" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '1.25rem 0' }}>
    {links.map(([id, to, label]) => <Link key={id} className={`btn ${active === id ? '' : 'btn-ghost'}`} aria-current={active === id ? 'page' : undefined} to={to}>{label}</Link>)}
  </nav>
}
