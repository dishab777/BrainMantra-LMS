/* HTTP workflow tests: guarded to local disposable PostgreSQL only. */
import 'dotenv/config'
import assert from 'node:assert/strict'
import pool from './db.js'
import { signStudentToken, signTeacherToken } from './middleware/auth.js'

const target = new URL(process.env.DATABASE_URL || 'postgresql://invalid')
if (!['localhost', '127.0.0.1'].includes(target.hostname) || !/test/i.test(target.pathname)) throw new Error('Refusing HTTP tests outside a local test database.')
process.env.VERCEL = '1'; process.env.LMS_SCHEDULER_SECRET = 'test-scheduler-secret'
const { default: app } = await import('./app.js')
const token = prefix => ({ Authorization: `Bearer ${prefix}` })
const run = String(Date.now()).slice(-7)
const mobile = suffix => `8${run}${String(suffix).padStart(2, '0')}`

async function main() {
  const server = app.listen(0); await new Promise(resolve => server.once('listening', resolve)); const base = `http://127.0.0.1:${server.address().port}/api`
  const request = (path, options = {}) => fetch(`${base}${path}`, { ...options, headers: { 'Content-Type':'application/json', ...(options.headers || {}) } })
  try {
    const course = (await pool.query('SELECT id FROM lms_courses WHERE level_number=1')).rows[0]; await pool.query('UPDATE lms_courses SET is_active=TRUE WHERE id=$1', [course.id])
    const teacherA = (await pool.query(`INSERT INTO teachers(name,email,password_hash,assigned_levels) VALUES($1,$2,$3,$4) RETURNING id,email,assigned_levels`, [`HTTP Teacher A ${run}`,`http-a-${run}@test.local`,'test',['1']])).rows[0]
    const teacherB = (await pool.query(`INSERT INTO teachers(name,email,password_hash,assigned_levels) VALUES($1,$2,$3,$4) RETURNING id,email,assigned_levels`, [`HTTP Teacher B ${run}`,`http-b-${run}@test.local`,'test',['2']])).rows[0]
    const studentA = (await pool.query(`INSERT INTO students(name,mobile,level) VALUES($1,$2,'l1') RETURNING id`, [`HTTP Student A ${run}`,mobile(1)])).rows[0]
    const studentB = (await pool.query(`INSERT INTO students(name,mobile,level) VALUES($1,$2,'l2') RETURNING id`, [`HTTP Student B ${run}`,mobile(2)])).rows[0]
    await pool.query('INSERT INTO lms_course_assignments(student_id,course_id,assigned_by) VALUES($1,$2,$3)', [studentA.id,course.id,teacherA.id])
    const teacherAToken = signTeacherToken(teacherA), teacherBToken = signTeacherToken(teacherB), studentAToken = signStudentToken(studentA), studentBToken = signStudentToken(studentB)
    assert.equal((await request('/lms/teacher/calendar')).status, 401)
    assert.equal((await request('/lms/teacher/calendar', { headers:token(studentAToken) })).status, 403)
    assert.equal((await request(`/lms/teacher/gradebook/${course.id}/attempts`, { headers:token(teacherBToken) })).status, 403)
    assert.equal((await request(`/lms/student/courses/${course.id}/content`, { headers:token(studentBToken) })).status, 404)
    const created = await request('/lms/teacher/calendar', { method:'POST', headers:token(teacherAToken), body:JSON.stringify({ course_id:course.id,title:'HTTP test event',starts_at:'2030-01-10T10:00:00Z',ends_at:'2030-01-10T11:00:00Z' }) }); assert.equal(created.status, 201); const event = await created.json()
    assert.equal((await request(`/lms/teacher/calendar/${event.id}`, { method:'PATCH',headers:token(teacherBToken),body:JSON.stringify({title:'forbidden'}) })).status, 403)
    const updated = await request(`/lms/teacher/calendar/${event.id}`, { method:'PATCH',headers:token(teacherAToken),body:JSON.stringify({title:'HTTP updated'}) }); assert.equal(updated.status, 200)
    const studentCalendar = await request('/lms/student/calendar', { headers:token(studentAToken) }); assert.equal(studentCalendar.status, 200); assert.ok((await studentCalendar.json()).some(item=>item.id===event.id && item.type==='event'))
    assert.equal((await request('/lms/internal/deadline-reminders',{method:'POST'})).status,401)
    assert.equal((await request('/lms/internal/deadline-reminders',{method:'POST',headers:{'x-lms-scheduler-secret':'wrong'}})).status,401)
    assert.equal((await request('/lms/internal/deadline-reminders',{method:'POST',headers:{'x-lms-scheduler-secret':'test-scheduler-secret'}})).status,200)
    assert.equal((await request(`/lms/teacher/reports/course/${course.id}.pdf`,{headers:token(teacherBToken)})).status,403)
    const report = await request(`/lms/teacher/reports/course/${course.id}.pdf`,{headers:token(teacherAToken)}); assert.equal(report.status,200); assert.equal(report.headers.get('content-type'),'application/pdf'); assert.ok((await report.arrayBuffer()).byteLength>10)
    assert.equal((await request(`/lms/teacher/calendar/${event.id}`, { method:'DELETE',headers:token(teacherAToken) })).status,204)
    console.log('HTTP LMS workflows passed:', JSON.stringify({ course: course.id, event: event.id }))
  } finally { await new Promise(resolve => server.close(resolve)); await pool.end() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
