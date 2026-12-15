import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../utils/api'
import { useAuth } from '../context/AuthContext'
import StudentLmsNavigation from '../components/StudentLmsNavigation'

const percent = (done, total) => total ? Math.round(Number(done) / Number(total) * 100) : 0

export default function LmsDashboard() {
  const [data, setData] = useState(null); const [error, setError] = useState('')
  const { student, logout } = useAuth(); const navigate = useNavigate()
  const load = () => { setError(''); api.get('/lms/student/dashboard').then(response => setData(response.data)).catch(e => setError(e.response?.data?.message || 'Could not load your learning dashboard.')) }
  useEffect(() => { load() }, [])
  const leave = () => { localStorage.removeItem('abacus_lms_student_token'); logout(); navigate('/') }
  if (!data && !error) return <main className="page" style={{ padding: '3rem' }}>Loading your learning dashboard…</main>
  if (error) return <main className="page" style={{ padding: '3rem' }}><h1>Learning dashboard unavailable</h1><p className="error-message">{error}</p><button className="btn" onClick={load}>Retry</button></main>
  const courses = data.courses || []
  return <main className="page" style={{ maxWidth: 1180, margin: '0 auto', padding: '2rem 1rem' }}>
    <header className="dash-hero"><div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}><div><p className="eyebrow">STUDENT LMS</p><h1>Welcome back, {student?.name || 'learner'}</h1><p>Continue with the courses your teacher has assigned to you.</p></div><button className="btn btn-ghost" onClick={leave}>Log out</button></div></header>
    <StudentLmsNavigation active="dashboard" />
    {!courses.length && <section className="card" style={{ padding: '2rem' }}><h2>No courses assigned yet</h2><p>Your teacher will manually assign the appropriate LMS course. Your legacy challenge level does not create LMS access automatically.</p></section>}
    {!!courses.length && <><section><h2>Continue learning</h2><div className="cards-grid">{courses.filter(course => course.next_lesson_id).slice(0, 3).map(course => <article className="card" key={course.assignment_id} style={{ padding: 20 }}><span className="badge badge-info">Level {course.level_number}</span><h3>{course.title}</h3><p>{course.completed_lessons} of {course.published_lessons} published lessons complete.</p><Link className="btn" to={`/lms/lessons/${course.next_lesson_id}?course=${course.assignment_id}`}>Continue lesson</Link></article>)}{!courses.some(course => course.next_lesson_id) && <article className="card" style={{ padding: 20 }}><h3>You are up to date</h3><p>There is no next published lesson available right now. Check your courses or assessments for new work.</p><Link className="btn" to="/lms/assessments">View assessments</Link></article>}</div></section>
    <section style={{ marginTop: 28 }}><h2>My courses</h2><div className="cards-grid">{courses.map(course => { const progress = percent(course.completed_lessons, course.published_lessons); return <article className="card" key={course.assignment_id} style={{ padding: 20 }}><span className="badge badge-info">Level {course.level_number}</span><h3>{course.title}</h3><p>{course.published_lessons ? `${course.completed_lessons} of ${course.published_lessons} published lessons complete` : 'No published learning materials yet.'}</p><div aria-label={`${progress}% lesson completion`} style={{ height: 9, background: 'var(--bg-elevated)', borderRadius: 8 }}><div style={{ width: `${progress}%`, height: '100%', borderRadius: 8, background: 'var(--accent-primary)' }} /></div><p style={{ fontSize: '.9rem', color: 'var(--text-muted)' }}>{progress}% complete{course.due_at ? ` · Due ${new Date(course.due_at).toLocaleDateString()}` : ''}</p><Link className="btn" to={`/lms/courses/${course.assignment_id}`}>Open course</Link></article> })}</div></section>
    <section style={{ marginTop: 28 }}><h2>Upcoming assessments</h2>{data.upcoming_assessments.length ? <div className="cards-grid">{data.upcoming_assessments.map(item => <article className="card" key={item.id} style={{ padding: 20 }}><h3>{item.title}</h3><p>{item.course_title} · {item.attempts_used}/{item.max_attempts} attempts used</p><p>{item.due_at ? `Due ${new Date(item.due_at).toLocaleString()}` : 'No due date'}{item.duration_minutes ? ` · ${item.duration_minutes} min` : ''}</p><Link className="btn" to={item.active_attempt_id ? `/lms/attempts/${item.active_attempt_id}` : '/lms/assessments'}>{item.active_attempt_id ? 'Resume assessment' : 'View assessment'}</Link></article>)}</div> : <p>No available assessments right now.</p>}</section>
    <section style={{ marginTop: 28 }}><h2>Recent activity</h2>{data.recent_activity.length ? <div className="card" style={{ padding: 20 }}>{data.recent_activity.map((item, index) => <p key={`${item.type}-${index}`} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}><strong>{item.type === 'lesson' ? 'Lesson completed' : item.type === 'result' ? 'Result released' : 'Assessment submitted'}:</strong> {item.title} · {item.course_title} <small>({new Date(item.occurred_at).toLocaleString()})</small></p>)}</div> : <p>Complete a lesson or assessment to see learning activity here.</p>}</section></>}
  </main>
}
