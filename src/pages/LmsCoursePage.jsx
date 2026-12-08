import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import api from '../utils/api'

export default function LmsCoursePage() {
  const { assignmentId } = useParams(); const [course, setCourse] = useState(null); const [error, setError] = useState('')
  useEffect(() => { api.get(`/lms/student/me/courses/${assignmentId}`).then(r => setCourse(r.data)).catch(e => setError(e.response?.data?.message || 'Course unavailable.')) }, [assignmentId])
  if (error) return <main className="page" style={{ padding:'3rem' }}><h1>Course unavailable</h1><p>{error}</p><Link className="btn" to="/lms">Back to my courses</Link></main>
  if (!course) return <main className="page" style={{ padding:'3rem' }}>Loading course…</main>
  return <main className="page" style={{ maxWidth:900, margin:'0 auto', padding:'2rem 1rem' }}><Link to="/lms">← My courses</Link><article className="card" style={{ padding:'2rem', marginTop:16 }}><span className="badge badge-info">Level {course.level_number}</span><h1>{course.title}</h1><p>{course.description || 'Your teacher has not added a description yet.'}</p>{course.teacher_instructions && <section><h3>Teacher instructions</h3><p>{course.teacher_instructions}</p></section>}<hr/><h2>Learning materials</h2><p>Learning materials and assessments have not been published for this course yet. Your teacher will make them available in the next stage.</p></article></main>
}
