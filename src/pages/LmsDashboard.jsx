import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../utils/api'
import { useAuth } from '../context/AuthContext'

export default function LmsDashboard() {
  const [courses, setCourses] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('')
  const { student, logout } = useAuth(); const navigate = useNavigate()
  useEffect(() => { api.get('/lms/student/me/courses').then(r => setCourses(r.data)).catch(e => setError(e.response?.data?.message || 'Could not load courses.')).finally(() => setLoading(false)) }, [])
  const leave = () => { localStorage.removeItem('abacus_lms_student_token'); logout(); navigate('/') }
  return <main className="page" style={{ maxWidth: 1100, margin: '0 auto', padding: '2rem 1rem' }}>
    <header className="dash-hero"><div style={{ display:'flex', justifyContent:'space-between', gap:16, alignItems:'center' }}><div><p className="eyebrow">STUDENT LMS</p><h1>Welcome, {student?.name}</h1><p>Your course access is managed by your teacher.</p></div><button className="btn btn-ghost" onClick={leave}>Log out</button></div></header>
    <nav aria-label="LMS navigation" style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:'1.5rem'}}><Link className="btn btn-ghost" to="/lms/progress">My progress</Link><Link className="btn btn-ghost" to="/lms/assessments">Assessments</Link><Link className="btn btn-ghost" to="/lms/results">Released results</Link><Link className="btn btn-ghost" to="/lms/updates">Updates</Link></nav>
    <section style={{ marginTop:'2rem' }}><h2>My assigned courses</h2>{loading && <p>Loading courses…</p>}{error && <p className="error-message">{error}</p>}{!loading && !error && courses.length === 0 && <div className="card" style={{ padding:'2rem', marginTop:16 }}><h3>No courses assigned yet</h3><p>Your legacy challenge level has been preserved, but it does not automatically grant LMS course access. Your teacher will assign the right course when ready.</p></div>}
      <div className="cards-grid" style={{ marginTop:16 }}>{courses.map(course => <article className="card" key={course.assignment_id} style={{ padding:'1.5rem' }}><span className="badge badge-info">Level {course.level_number}</span><h3>{course.title}</h3><p>{course.description || 'Course details will be published by your teacher.'}</p><p style={{ color:'var(--text-muted)', fontSize:'.85rem' }}>Assigned {new Date(course.assigned_at).toLocaleDateString()}{course.due_at ? ` · Due ${new Date(course.due_at).toLocaleDateString()}` : ''}</p><Link className="btn" to={`/lms/courses/${course.assignment_id}`}>Open course</Link></article>)}</div>
    </section></main>
}
