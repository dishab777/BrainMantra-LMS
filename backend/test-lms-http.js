/* global process */
/* HTTP workflow tests: guarded to local disposable PostgreSQL only. */
import 'dotenv/config'
import assert from 'node:assert/strict'
import pool from './db.js'
import { signAdminToken, signStudentToken, signTeacherToken } from './middleware/auth.js'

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
    const teacherAToken = signTeacherToken(teacherA), teacherBToken = signTeacherToken(teacherB), studentAToken = signStudentToken(studentA), studentBToken = signStudentToken(studentB), adminToken = signAdminToken({ id: 1, email: 'http-admin@test.local' })
    assert.equal((await request('/lms/teacher/calendar')).status, 401)
    assert.equal((await request('/lms/teacher/calendar', { headers:token(studentAToken) })).status, 403)
    assert.equal((await request(`/lms/teacher/gradebook/${course.id}/attempts`, { headers:token(teacherBToken) })).status, 403)
    assert.equal((await request(`/lms/teacher/courses/${course.id}/students`, { headers:token(teacherBToken) })).status, 403)
    assert.equal((await request(`/lms/teacher/courses/${course.id}/students`, { headers:token(teacherAToken) })).status, 200)
    const performance = await request(`/lms/teacher/courses/${course.id}/performance`, { headers:token(teacherAToken) }); assert.equal(performance.status, 200); assert.equal((await performance.json()).course.id, course.id)
    assert.equal((await request(`/lms/teacher/courses/${course.id}/performance`, { headers:token(teacherBToken) })).status, 403)
    assert.equal((await request('/admin/performance', { headers:token(adminToken) })).status, 200)
    const teachers = await request('/admin/teachers', { headers:token(adminToken) }); assert.equal(teachers.status, 200); assert.ok((await teachers.json()).some(item => item.id === teacherA.id))
    assert.equal((await request(`/admin/teachers/${teacherA.id}/profile`, { headers:token(adminToken) })).status, 200)
    assert.equal((await request(`/admin/teachers/${teacherA.id}/profile`, { headers:token(teacherAToken) })).status, 403)
    assert.equal((await request('/lms/teacher/questions', { method:'POST',headers:token(teacherBToken),body:JSON.stringify({course_id:course.id,prompt:'Forbidden question',question_type:'mcq',options:['A'],answer_key:{value:'A'}}) })).status, 403)
    assert.equal((await request(`/lms/student/courses/${course.id}/content`, { headers:token(studentBToken) })).status, 404)
    const studentDashboard = await request('/lms/student/dashboard', { headers:token(studentAToken) }); assert.equal(studentDashboard.status,200); assert.ok((await studentDashboard.json()).courses.some(item=>item.course_id===course.id))
    const moduleOneResponse = await request(`/lms/teacher/courses/${course.id}/modules`, { method:'POST',headers:token(teacherAToken),body:JSON.stringify({title:`HTTP module one ${run}`,status:'draft'}) }); assert.equal(moduleOneResponse.status,201); const moduleOne=await moduleOneResponse.json()
    const moduleTwoResponse = await request(`/lms/teacher/courses/${course.id}/modules`, { method:'POST',headers:token(teacherAToken),body:JSON.stringify({title:`HTTP module two ${run}`,status:'draft'}) }); assert.equal(moduleTwoResponse.status,201); const moduleTwo=await moduleTwoResponse.json()
    assert.equal((await request(`/lms/teacher/modules/${moduleOne.id}`, { method:'PUT',headers:token(teacherBToken),body:JSON.stringify({title:'forbidden'}) })).status,403)
    const moduleContent = await request(`/lms/teacher/courses/${course.id}/content`, { headers:token(teacherAToken) }); assert.equal(moduleContent.status,200); const moduleIds=(await moduleContent.json()).modules.map(item=>item.id).reverse()
    assert.equal((await request(`/lms/teacher/courses/${course.id}/modules/order`, { method:'PUT',headers:token(teacherAToken),body:JSON.stringify({module_ids:moduleIds}) })).status,200)
    const lessonOneResponse=await request(`/lms/teacher/modules/${moduleOne.id}/lessons`, { method:'POST',headers:token(teacherAToken),body:JSON.stringify({title:`HTTP lesson one ${run}`,status:'draft'}) }); assert.equal(lessonOneResponse.status,201); const lessonOne=await lessonOneResponse.json()
    const lessonTwoResponse=await request(`/lms/teacher/modules/${moduleOne.id}/lessons`, { method:'POST',headers:token(teacherAToken),body:JSON.stringify({title:`HTTP lesson two ${run}`,status:'draft'}) }); assert.equal(lessonTwoResponse.status,201); const lessonTwo=await lessonTwoResponse.json()
    assert.equal((await request(`/lms/teacher/modules/${moduleOne.id}/lessons/order`, { method:'PUT',headers:token(teacherAToken),body:JSON.stringify({lesson_ids:[lessonTwo.id,lessonOne.id]}) })).status,200)
    assert.equal((await request(`/lms/teacher/lessons/${lessonOne.id}`, { method:'PUT',headers:token(teacherAToken),body:JSON.stringify({status:'published'}) })).status,200)
    const resourceResponse = await request(`/lms/teacher/lessons/${lessonOne.id}/resources`, { method:'POST',headers:token(teacherAToken),body:JSON.stringify({resource_name:'HTTP resource',resource_type:'link',resource_url:'https://example.test/resource'}) }); assert.equal(resourceResponse.status,201); const resourceItem=await resourceResponse.json()
    assert.equal((await request(`/lms/teacher/resources/${resourceItem.id}`, { method:'PUT',headers:token(teacherAToken),body:JSON.stringify({resource_name:'HTTP resource updated',resource_type:'link',resource_url:'https://example.test/updated'}) })).status,200)
    const content = await request(`/lms/teacher/courses/${course.id}/content`, { headers:token(teacherAToken) }); assert.equal(content.status,200); assert.ok((await content.json()).modules.some(item=>item.id===moduleOne.id && item.lessons.some(lesson=>lesson.id===lessonOne.id && lesson.resources.length===1)))
    assert.equal((await request(`/lms/teacher/modules/${moduleOne.id}`, { method:'DELETE',headers:token(teacherAToken) })).status,409)
    assert.equal((await request(`/lms/teacher/lessons/${lessonTwo.id}`, { method:'DELETE',headers:token(teacherAToken) })).status,200)
    const created = await request('/lms/teacher/calendar', { method:'POST', headers:token(teacherAToken), body:JSON.stringify({ course_id:course.id,title:'HTTP test event',starts_at:'2030-01-10T10:00:00Z',ends_at:'2030-01-10T11:00:00Z' }) }); assert.equal(created.status, 201); const event = await created.json()
    assert.equal((await request(`/lms/teacher/calendar/${event.id}`, { method:'PATCH',headers:token(teacherBToken),body:JSON.stringify({title:'forbidden'}) })).status, 403)
    const updated = await request(`/lms/teacher/calendar/${event.id}`, { method:'PATCH',headers:token(teacherAToken),body:JSON.stringify({title:'HTTP updated'}) }); assert.equal(updated.status, 200)
    const studentCalendar = await request('/lms/student/calendar', { headers:token(studentAToken) }); assert.equal(studentCalendar.status, 200); assert.ok((await studentCalendar.json()).some(item=>item.id===event.id && item.type==='event'))
    const mcq = await request('/lms/teacher/questions', { method:'POST',headers:token(teacherAToken),body:JSON.stringify({course_id:course.id,prompt:`HTTP MCQ ${run}`,question_type:'mcq',options:['A','B'],answer_key:{value:'A'},marks:2}) }); if(mcq.status!==201) throw new Error(`Question creation failed: ${await mcq.text()}`); const mcqQuestion=await mcq.json()
    const short = await request('/lms/teacher/questions', { method:'POST',headers:token(teacherAToken),body:JSON.stringify({course_id:course.id,prompt:`HTTP short ${run}`,question_type:'short_answer',answer_key:{},marks:3}) }); assert.equal(short.status,201); const shortQuestion=await short.json()
    const assessmentRequest = await request('/lms/teacher/assessments', { method:'POST',headers:token(teacherAToken),body:JSON.stringify({course_id:course.id,title:`HTTP assessment ${run}`,max_attempts:1}) }); assert.equal(assessmentRequest.status,201); const assessment=await assessmentRequest.json()
    assert.equal((await request(`/lms/teacher/assessments/${assessment.id}/questions`,{method:'POST',headers:token(teacherAToken),body:JSON.stringify({question_id:mcqQuestion.id})})).status,201)
    assert.equal((await request(`/lms/teacher/assessments/${assessment.id}/questions`,{method:'POST',headers:token(teacherAToken),body:JSON.stringify({question_id:shortQuestion.id})})).status,201)
    const draft = await request(`/lms/teacher/assessments/${assessment.id}`, { headers:token(teacherAToken) }); assert.equal(draft.status, 200); const draftBody = await draft.json(); assert.equal(draftBody.questions.length, 2); assert.equal(JSON.stringify(draftBody.questions).includes('answer_key'), false)
    assert.equal((await request(`/lms/teacher/assessments/${assessment.id}`,{method:'PUT',headers:token(teacherAToken),body:JSON.stringify({title:`HTTP assessment edited ${run}`})})).status,200)
    assert.equal((await request(`/lms/teacher/assessments/${assessment.id}/questions`,{method:'POST',headers:token(teacherAToken),body:JSON.stringify({question_id:mcqQuestion.id})})).status,409)
    assert.equal((await request(`/lms/teacher/assessments/${assessment.id}/questions/order`,{method:'PUT',headers:token(teacherAToken),body:JSON.stringify({question_ids:draftBody.questions.map(item=>item.id).reverse()})})).status,200)
    assert.equal((await request(`/lms/teacher/assessments/${assessment.id}/publish`,{method:'POST',headers:token(teacherAToken)})).status,200)
    assert.equal((await request(`/lms/teacher/assessments/${assessment.id}`,{method:'PUT',headers:token(teacherAToken),body:JSON.stringify({title:'not allowed'})})).status,409)
    assert.equal((await request(`/lms/teacher/assessments/${assessment.id}/questions`,{method:'POST',headers:token(teacherAToken),body:JSON.stringify({question_id:mcqQuestion.id})})).status,409)
    assert.equal((await request(`/lms/teacher/assessment-questions/${draftBody.questions[0].id}`,{method:'DELETE',headers:token(teacherAToken)})).status,409)
    const listed = await request('/lms/student/assessments',{headers:token(studentAToken)}); assert.equal(listed.status,200); assert.ok((await listed.json()).some(item=>item.id===assessment.id))
    assert.equal((await request('/lms/student/assessments',{headers:token(studentBToken)})).status,200)
    const started=await request(`/lms/student/assessments/${assessment.id}/start`,{method:'POST',headers:token(studentAToken)}); if(started.status!==201) throw new Error(`Attempt start failed: ${await started.text()}`); const attempt=await started.json()
    const safeAttempt=await request(`/lms/student/attempts/${attempt.id}`,{headers:token(studentAToken)}); assert.equal(safeAttempt.status,200); const safeBody=await safeAttempt.json(); assert.equal(JSON.stringify(safeBody).includes('answer_key'),false)
    assert.equal((await request(`/lms/student/attempts/${attempt.id}`,{headers:token(studentBToken)})).status,404)
    for(const question of safeBody.questions){const answer=question.question.question_type==='mcq'?'A':'A manual response';assert.equal((await request(`/lms/student/attempts/${attempt.id}/answers`,{method:'PUT',headers:token(studentAToken),body:JSON.stringify({assessment_question_id:question.id,answer})})).status,200)}
    const submitted=await request(`/lms/student/attempts/${attempt.id}/submit`,{method:'POST',headers:token(studentAToken)});assert.equal(submitted.status,200);assert.equal((await submitted.json()).status,'pending_manual_grading')
    assert.equal((await request(`/lms/student/attempts/${attempt.id}/submit`,{method:'POST',headers:token(studentAToken)})).status,409)
    const detail=await request(`/lms/teacher/attempts/${attempt.id}/details`,{headers:token(teacherAToken)});assert.equal(detail.status,200);const detailBody=await detail.json();assert.equal(JSON.stringify(detailBody.responses).includes('answer_key'),false)
    assert.equal((await request(`/lms/teacher/attempts/${attempt.id}/details`,{headers:token(teacherBToken)})).status,403)
    const manual=detailBody.responses.find(item=>item.needs_manual_grading);assert.ok(manual);assert.equal((await request(`/lms/teacher/attempts/${attempt.id}/grade`,{method:'POST',headers:token(teacherAToken),body:JSON.stringify({responses:[{response_id:manual.id,awarded_marks:99}]})})).status,400)
    assert.equal((await request(`/lms/teacher/attempts/${attempt.id}/grade`,{method:'POST',headers:token(teacherBToken),body:JSON.stringify({responses:[{response_id:manual.id,awarded_marks:1}]})})).status,403)
    assert.equal((await request(`/lms/teacher/attempts/${attempt.id}/grade`,{method:'POST',headers:token(teacherAToken),body:JSON.stringify({responses:[{response_id:manual.id,awarded_marks:3,feedback:'Good work'}],feedback:'Overall feedback'})})).status,200)
    assert.equal((await request(`/lms/student/results`,{headers:token(studentAToken)}).then(r=>r.json())).some(item=>item.id===attempt.id),false)
    assert.equal((await request(`/lms/teacher/attempts/${attempt.id}/release-result`,{method:'POST',headers:token(teacherAToken)})).status,200)
    const results=await request('/lms/student/results',{headers:token(studentAToken)});assert.equal(results.status,200);assert.ok((await results.json()).some(item=>item.id===attempt.id))
    const submissions = await request(`/lms/teacher/gradebook/${course.id}/attempts?assessment_id=${assessment.id}`, { headers:token(teacherAToken) }); assert.equal(submissions.status, 200); assert.ok((await submissions.json()).records.some(item => item.id === attempt.id))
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
