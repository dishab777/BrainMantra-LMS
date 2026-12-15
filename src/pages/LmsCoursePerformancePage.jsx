import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { teacherApi } from '../utils/api'
import LmsCourseNavigation from '../components/LmsCourseNavigation'

const rootFor = role => role === 'admin' ? '/admin/lms/courses' : '/teacher/lms/courses'
const percent = value => value == null ? 'No released results' : `${Number(value).toFixed(1)}%`

export default function LmsCoursePerformancePage({ role = 'teacher' }) {
  const { courseId } = useParams()
  const [courses, setCourses] = useState([])
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [courseResponse, performanceResponse] = await Promise.all([
        teacherApi.get('/lms/teacher/courses'),
        teacherApi.get(`/lms/teacher/courses/${courseId}/performance`),
      ])
      setCourses(courseResponse.data); setData(performanceResponse.data)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load course performance.')
      setData(null)
    } finally { setLoading(false) }
  }, [courseId])
  useEffect(() => { void load() }, [load])
  const students = useMemo(() => (data?.students || []).filter(student => `${student.name} ${student.username || ''}`.toLowerCase().includes(search.toLowerCase())), [data, search])
  const metrics = data?.metrics
  const maxDistribution = Math.max(1, ...(data?.score_distribution || []).map(item => Number(item.count)))
  const prefix = rootFor(role)
  if (loading) return <main className="page" style={{ padding: '2rem' }}>Loading course performance…</main>
  if (error) return <main className="page" style={{ maxWidth: 900, margin: '0 auto', padding: '2rem 1rem' }}><Link className="btn btn-ghost" to={prefix}>Back to courses</Link><section className="card" style={{ padding: 20, marginTop: 20 }}><h1>Performance unavailable</h1><p className="error-message">{error}</p><button className="btn" onClick={load}>Retry</button></section></main>
  if (!data) return null
  const activityPercent = Number(metrics.assigned_students) ? Math.round(Number(metrics.students_with_activity) / Number(metrics.assigned_students) * 100) : 0
  return <main className="page" style={{ maxWidth: 1320, margin: '0 auto', padding: '2rem 1rem' }}>
    <nav style={{ fontSize: '.9rem', marginBottom: 16 }}><Link to={prefix}>{role === 'admin' ? 'Admin LMS' : 'Teacher LMS'}</Link> <span>›</span> <Link to={`${prefix}/${courseId}/students`}>{data.course.title}</Link> <span>› Performance</span></nav>
    <header className="dash-hero"><p className="eyebrow">COURSE PERFORMANCE</p><h1>{data.course.title}</h1><p>Only explicit LMS assignments, published learning content, and recorded assessment attempts are included.</p></header>
    {role === 'teacher' && <LmsCourseNavigation courseId={courseId} active="performance" />}
    <section className="card" style={{ padding: 18, marginTop: 20 }}><label>Switch course <select value={courseId} onChange={event => { window.location.assign(`${prefix}/${event.target.value}/performance`) }}>{courses.map(course => <option key={course.id} value={course.id}>Level {course.level_number}: {course.title}</option>)}</select></label></section>
    <section className="stats-grid" style={{ marginTop: 20 }}>{[
      ['Assigned students', metrics.assigned_students], ['Learning activity', `${metrics.students_with_activity} (${activityPercent}%)`], ['Published modules', metrics.published_modules], ['Published lessons', metrics.published_lessons], ['Completed lessons', metrics.completed_lessons], ['Assessment attempts', metrics.assessment_participation], ['Released average', percent(metrics.released_average)], ['Pending grading', metrics.pending_grading],
    ].map(([label, value]) => <div className="stat-card" key={label}><span>{label}</span><strong>{value}</strong></div>)}</section>
    <div className="cards-grid" style={{ marginTop: 20 }}>
      <section className="card" style={{ padding: 20 }}><h2>Released score distribution</h2>{data.score_distribution.length ? data.score_distribution.map(item => <div key={item.band} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 32px', gap: 8, alignItems: 'center', marginTop: 12 }}><span>{item.band}</span><div aria-label={`${item.band}: ${item.count} released attempt(s)`} style={{ height: 12, borderRadius: 6, background: 'var(--border)' }}><div style={{ height: '100%', borderRadius: 6, width: `${Math.round(Number(item.count) / maxDistribution * 100)}%`, background: 'var(--primary)' }} /></div><strong>{item.count}</strong></div>) : <p>No released assessment results yet. Release evaluated attempts to populate this distribution.</p>}</section>
      <section className="card" style={{ padding: 20 }}><h2>Assessment participation</h2>{data.assessments.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Assessment</th><th>Submissions</th><th>Pending grading</th><th>Released average</th></tr></thead><tbody>{data.assessments.map(assessment => <tr key={assessment.id}><td>{assessment.title}<small style={{ display: 'block' }}>{assessment.status}</small></td><td>{assessment.submissions}</td><td>{assessment.pending_grading}</td><td>{percent(assessment.released_average)}</td></tr>)}</tbody></table></div> : <p>No assessments exist for this course yet.</p>}</section>
    </div>
    <section className="card" style={{ padding: 20, marginTop: 20 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><div><h2>Student progress</h2><p>Students requiring attention have no recorded lesson activity, incomplete published lessons, or pending grading.</p></div><input aria-label="Search performance students" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search student" /></div><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Student</th><th>Lessons</th><th>Submitted attempts</th><th>Released average</th><th>Pending grading</th><th>Attention</th></tr></thead><tbody>{students.map(student => { const needsAttention = Number(student.published_lessons) > Number(student.completed_lessons) || (Number(student.published_lessons) > 0 && Number(student.completed_lessons) === 0) || Number(student.pending_grading) > 0; return <tr key={student.id}><td>{student.name}<small style={{ display: 'block' }}>{student.username || `ID ${student.id}`}</small></td><td>{student.completed_lessons}/{student.published_lessons}</td><td>{student.submitted_attempts}</td><td>{percent(student.released_average)}</td><td>{student.pending_grading}</td><td>{needsAttention ? 'Needs attention' : 'On track'}</td></tr> })}{!students.length && <tr><td colSpan="6">No explicitly assigned students match this view.</td></tr>}</tbody></table></div></section>
  </main>
}
