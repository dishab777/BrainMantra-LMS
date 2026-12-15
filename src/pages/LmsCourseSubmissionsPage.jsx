import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { teacherApi } from '../utils/api'
import LmsCourseNavigation from '../components/LmsCourseNavigation'

const root = role => role === 'admin' ? '/admin/lms/courses' : '/teacher/lms/courses'

export default function LmsCourseSubmissionsPage({ role = 'teacher' }) {
  const { courseId } = useParams()
  const [params, setParams] = useSearchParams()
  const [courses, setCourses] = useState([]), [assessments, setAssessments] = useState([]), [records, setRecords] = useState([]), [course, setCourse] = useState(null)
  const [loading, setLoading] = useState(true), [error, setError] = useState('')
  const assessmentId = params.get('assessment') || '', search = params.get('search') || '', status = params.get('status') || ''
  const update = values => setParams(Object.fromEntries(Object.entries({ assessment: assessmentId, search, status, ...values }).filter(([, value]) => value)))
  const load = useCallback(async () => { setLoading(true); setError(''); try {
    const [courseList, assessmentList, attempts] = await Promise.all([
      teacherApi.get('/lms/teacher/courses'), teacherApi.get('/lms/teacher/assessments'),
      teacherApi.get(`/lms/teacher/gradebook/${courseId}/attempts`, { params: { assessment_id: assessmentId, search, status, page_size: 100, sort: 'submitted', direction: 'desc' } }),
    ])
    const selected = courseList.data.find(item => String(item.id) === String(courseId))
    if (!selected) throw new Error('This course is unavailable.')
    setCourses(courseList.data); setCourse(selected); setAssessments(assessmentList.data.filter(item => String(item.course_id) === String(courseId))); setRecords(attempts.data.records)
  } catch (requestError) { setError(requestError.response?.data?.message || requestError.message || 'Could not load LMS submissions.') } finally { setLoading(false) } }, [courseId, assessmentId, search, status])
  useEffect(() => { void load() }, [load])
  const prefix = root(role)
  if (loading) return <main className="page" style={{ padding: '2rem' }}>Loading LMS submissions…</main>
  if (error) return <main className="page" style={{ padding: '2rem' }}><Link className="btn btn-ghost" to={prefix}>Back to courses</Link><p className="error-message" style={{ marginTop: 16 }}>{error}</p><button className="btn" onClick={load}>Retry</button></main>
  return <main className="page" style={{ maxWidth: 1280, margin: '0 auto', padding: '2rem 1rem' }}>
    <nav style={{ fontSize: '.9rem', marginBottom: 16 }}><Link to={prefix}>{role === 'admin' ? 'Admin LMS' : 'Teacher LMS'}</Link> <span>›</span> <Link to={`${prefix}/${courseId}/students`}>{course?.title}</Link> <span>› Submissions</span></nav>
    <header className="dash-hero"><p className="eyebrow">LMS ASSESSMENT SUBMISSIONS</p><h1>{course?.title}</h1><p>Only submitted attempts from explicitly assigned students are displayed. Review and grading remain protected by course authorization.</p></header>
    {role === 'teacher' && <LmsCourseNavigation courseId={courseId} active="submissions" />}
    <section className="card" style={{ padding: 18, marginTop: 20 }}><div className="form-row"><label>Course<select value={courseId} onChange={event => window.location.assign(`${prefix}/${event.target.value}/submissions`)}>{courses.map(item => <option value={item.id} key={item.id}>Level {item.level_number}: {item.title}</option>)}</select></label><label>Assessment<select value={assessmentId} onChange={event => update({ assessment: event.target.value })}><option value="">All assessments</option>{assessments.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}</select></label><label>Search student<input value={search} onChange={event => update({ search: event.target.value })} placeholder="Name or username" /></label><label>Status<select value={status} onChange={event => update({ status: event.target.value })}><option value="">All statuses</option><option value="pending_manual_grading">Pending grading</option><option value="evaluated">Evaluated</option><option value="in_progress">In progress</option></select></label></div><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Link className="btn btn-ghost btn-sm" to={`${prefix}/${courseId}/students`}>Students</Link><Link className="btn btn-ghost btn-sm" to={`${prefix}/${courseId}/performance`}>Performance</Link>{role !== 'admin' && <Link className="btn btn-ghost btn-sm" to={`/teacher/lms/gradebook?course=${courseId}`}>Gradebook</Link>}</div></section>
    <section className="card" style={{ padding: 20, marginTop: 20 }}><p>{records.length} matching attempt(s)</p><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Student</th><th>Assessment</th><th>Attempt</th><th>Submitted</th><th>Score</th><th>Grading</th><th>Result</th><th /></tr></thead><tbody>{records.map(row => <tr key={row.id}><td>{row.student_name}<small style={{ display: 'block' }}>{row.username || `ID ${row.student_id}`}</small></td><td>{row.assessment_title}</td><td>{row.attempt_number}</td><td>{row.submitted_at ? new Date(row.submitted_at).toLocaleString() : 'Not submitted'}</td><td>{row.score == null ? '—' : `${row.score}/${row.total_marks}`}</td><td>{row.status === 'pending_manual_grading' ? 'Pending grading' : row.status}</td><td>{row.result_released ? 'Released' : 'Not released'}</td><td><Link className="btn btn-ghost btn-sm" to={`/teacher/lms/attempts/${row.id}`}>Review</Link></td></tr>)}{!records.length && <tr><td colSpan="8">No LMS assessment submissions match these filters.</td></tr>}</tbody></table></div></section>
  </main>
}
