/* global Buffer, process */
/** Stage 2 LMS API. Legacy student level is intentionally never used for course enrolment. */
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import * as XLSX from 'xlsx'
import { timingSafeEqual } from 'crypto'
import pool from '../db.js'
import { requireStudent, requireTeacher } from '../middleware/auth.js'

const router = Router()
const staff = (req, res, next) => requireTeacher(req, res, next)
const actorId = req => req.teacher?.role === 'admin' ? null : req.teacher?.id
const cleanHtml = value => String(value || '').replace(/<\/?(script|style)[^>]*>/gi, '').replace(/\son\w+\s*=\s*(['"]).*?\1/gi, '').replace(/javascript:/gi, '')
const validUrl = value => { try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) } catch { return false } }

function page(value, fallback = 1) { return Math.max(1, Number.parseInt(value, 10) || fallback) }
router.get('/teacher/dashboard', staff, async (_req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM students) AS total_students,
        (SELECT COUNT(*) FROM lms_courses) AS total_courses,
        (SELECT COUNT(*) FROM lms_courses WHERE is_active) AS active_courses,
        (SELECT COUNT(*) FROM lms_course_assignments) AS total_assignments,
        (SELECT COUNT(*) FROM students s WHERE NOT EXISTS (SELECT 1 FROM lms_course_assignments a WHERE a.student_id = s.id AND a.status IN ('assigned','in_progress'))) AS unassigned_students
    `)
    const recent = await pool.query(`SELECT a.id, a.assigned_at, a.status, s.name AS student_name, c.title AS course_title
      FROM lms_course_assignments a JOIN students s ON s.id=a.student_id JOIN lms_courses c ON c.id=a.course_id
      ORDER BY a.assigned_at DESC LIMIT 8`)
    res.json({ ...rows[0], recent_assignments: recent.rows })
  } catch (error) { res.status(500).json({ message: 'Could not load LMS dashboard.' }) }
})

router.get('/teacher/students', staff, async (req, res) => {
  try {
    const limit = Math.min(100, page(req.query.limit, 25)); const current = page(req.query.page)
    const search = String(req.query.search || '').trim(); const status = String(req.query.status || '')
    const params = []; let where = ''
    if (search) { params.push(`%${search}%`); where += ` WHERE (s.name ILIKE $1 OR s.username ILIKE $1 OR s.mobile ILIKE $1 OR CAST(s.id AS TEXT) = $2)`; params.push(search) }
    const having = status === 'unassigned' ? ' HAVING COUNT(a.id) FILTER (WHERE a.status IN (\'assigned\',\'in_progress\')) = 0' : ''
    const query = `SELECT s.id,s.name,s.username,s.mobile,s.level AS legacy_level,s.registration_date,
      COUNT(a.id) FILTER (WHERE a.status IN ('assigned','in_progress')) AS active_assignment_count,
      COALESCE(JSONB_AGG(JSONB_BUILD_OBJECT('id',c.id,'title',c.title,'status',a.status) ORDER BY a.assigned_at DESC) FILTER (WHERE a.id IS NOT NULL), '[]') AS assignments
      FROM students s LEFT JOIN lms_course_assignments a ON a.student_id=s.id LEFT JOIN lms_courses c ON c.id=a.course_id${where}
      GROUP BY s.id${having} ORDER BY s.registration_date DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`
    const rows = await pool.query(query, [...params, limit, (current - 1) * limit])
    res.json({ students: rows.rows, page: current, limit })
  } catch { res.status(500).json({ message: 'Could not load LMS students.' }) }
})

router.get('/teacher/students/:id', staff, async (req, res) => {
  try {
    const result = await pool.query(`SELECT s.id,s.name,s.username,s.mobile,s.level AS legacy_level,s.registration_date,
      COALESCE(JSONB_AGG(JSONB_BUILD_OBJECT('id',a.id,'course_id',c.id,'course_title',c.title,'level_number',c.level_number,'status',a.status,'assigned_at',a.assigned_at,'due_at',a.due_at) ORDER BY a.assigned_at DESC) FILTER (WHERE a.id IS NOT NULL),'[]') AS assignments
      FROM students s LEFT JOIN lms_course_assignments a ON a.student_id=s.id LEFT JOIN lms_courses c ON c.id=a.course_id WHERE s.id=$1 GROUP BY s.id`, [req.params.id])
    if (!result.rows[0]) return res.status(404).json({ message: 'Student not found.' })
    res.json(result.rows[0])
  } catch { res.status(500).json({ message: 'Could not load LMS student.' }) }
})

router.post('/teacher/students', staff, async (req, res) => {
  try {
    const { name, mobile, username, password, legacy_level = 'unassigned' } = req.body
    if (!name || !mobile || !username || !password) return res.status(400).json({ message: 'Name, mobile, username, and password are required.' })
    if (!/^\d{10}$/.test(String(mobile))) return res.status(400).json({ message: 'Mobile must contain 10 digits.' })
    if (String(password).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters.' })
    const hash = await bcrypt.hash(String(password), 12)
    const result = await pool.query(`INSERT INTO students (name,mobile,username,password_hash,level,registration_date)
      VALUES ($1,$2,$3,$4,$5,NOW()) RETURNING id,name,mobile,username,level AS legacy_level,registration_date`, [name.trim(), String(mobile), String(username).trim().toLowerCase(), hash, legacy_level])
    res.status(201).json(result.rows[0])
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ message: 'A student with that mobile number or username already exists.' })
    res.status(500).json({ message: 'Could not create student.' })
  }
})

router.get('/teacher/courses', staff, async (req, res) => {
  try {
    const result = await pool.query(`SELECT c.*,
      (SELECT COUNT(*) FROM lms_course_assignments a WHERE a.course_id=c.id AND a.status IN ('assigned','in_progress','completed'))::int AS assigned_students,
      (SELECT COUNT(*) FROM lms_modules m WHERE m.course_id=c.id AND m.status='published')::int AS published_modules,
      (SELECT COUNT(*) FROM lms_lessons l JOIN lms_modules m ON m.id=l.module_id WHERE m.course_id=c.id AND l.status='published')::int AS published_lessons,
      (SELECT COUNT(*) FROM lms_assessments a WHERE a.course_id=c.id AND a.status='published')::int AS published_assessments,
      (SELECT COUNT(*) FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE a.course_id=c.id AND t.status='pending_manual_grading')::int AS pending_evaluations
      FROM lms_courses c ORDER BY c.level_number`)
    const courses = []
    for (const course of result.rows) if (await teacherOwnsCourse(req, course.id)) courses.push(course)
    res.json(courses)
  } catch { res.status(500).json({ message: 'Could not load courses.' }) }
})

router.get('/teacher/courses/:courseId/students', staff, async (req, res) => {
  try {
    if (!await requireCourseOwnership(req, res, req.params.courseId)) return
    const search = String(req.query.search || '').trim()
    const params = [req.params.courseId]
    let where = 'ca.course_id=$1 AND ca.status IN (\'assigned\',\'in_progress\',\'completed\')'
    if (search) { params.push(`%${search}%`); where += ` AND (s.name ILIKE $2 OR s.username ILIKE $2 OR s.mobile ILIKE $2)` }
    const rows = await pool.query(`SELECT s.id,s.name,s.username,s.mobile,ca.id assignment_id,ca.assigned_at,ca.status assignment_status,
      COUNT(DISTINCT l.id) FILTER(WHERE l.status='published')::int published_lessons,
      COUNT(DISTINCT p.lesson_id) FILTER(WHERE p.completed)::int completed_lessons,
      AVG(t.percentage) FILTER(WHERE t.result_released) released_average,
      MAX(t.submitted_at) AS last_assessment_at
      FROM lms_course_assignments ca JOIN students s ON s.id=ca.student_id
      LEFT JOIN lms_modules m ON m.course_id=ca.course_id AND m.status='published'
      LEFT JOIN lms_lessons l ON l.module_id=m.id AND l.status='published'
      LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=s.id
      LEFT JOIN lms_assessments a ON a.course_id=ca.course_id
      LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=s.id
      WHERE ${where} GROUP BY s.id,ca.id ORDER BY s.name`, params)
    res.json(rows.rows)
  } catch { res.status(500).json({ message: 'Could not load course students.' }) }
})

router.patch('/teacher/courses/:id', staff, async (req, res) => {
  try {
    if (!await requireCourseOwnership(req, res, req.params.id)) return
    const { title, description, instructions, learning_objectives, is_active } = req.body
    const result = await pool.query(`UPDATE lms_courses SET title=COALESCE($1,title),description=COALESCE($2,description),instructions=COALESCE($3,instructions),learning_objectives=COALESCE($4,learning_objectives),is_active=COALESCE($5,is_active),updated_at=NOW() WHERE id=$6 RETURNING *`, [title, description, instructions, learning_objectives, typeof is_active === 'boolean' ? is_active : null, req.params.id])
    if (!result.rows[0]) return res.status(404).json({ message: 'Course not found.' })
    res.json(result.rows[0])
  } catch { res.status(500).json({ message: 'Could not update course.' }) }
})

router.get('/teacher/courses/:courseId/content', staff, async (req, res) => {
  try {
    if (!await requireCourseOwnership(req, res, req.params.courseId)) return
    const course = await pool.query('SELECT * FROM lms_courses WHERE id=$1', [req.params.courseId])
    if (!course.rows[0]) return res.status(404).json({ message: 'Course not found.' })
    const modules = await pool.query(`SELECT m.*, COALESCE(JSONB_AGG(JSONB_BUILD_OBJECT('id',l.id,'title',l.title,'description',l.description,'content',l.content,'video_url',l.video_url,'display_order',l.display_order,'status',l.status,'resources',(SELECT COALESCE(JSONB_AGG(JSONB_BUILD_OBJECT('id',r.id,'resource_name',r.resource_name,'resource_url',r.resource_url,'resource_type',r.resource_type)),'[]'::jsonb) FROM lms_lesson_resources r WHERE r.lesson_id=l.id)) ORDER BY l.display_order) FILTER (WHERE l.id IS NOT NULL),'[]') lessons FROM lms_modules m LEFT JOIN lms_lessons l ON l.module_id=m.id WHERE m.course_id=$1 GROUP BY m.id ORDER BY m.display_order`, [req.params.courseId])
    res.json({ course: course.rows[0], modules: modules.rows })
  } catch { res.status(500).json({ message: 'Could not load course content.' }) }
})

router.post('/teacher/courses/:courseId/modules', staff, async (req, res) => {
  try { if (!await requireCourseOwnership(req, res, req.params.courseId)) return; const { title, description = '', status = 'draft' } = req.body; if (!title?.trim()) return res.status(400).json({ message:'Module title is required.' })
    const result=await pool.query(`INSERT INTO lms_modules(course_id,title,description,status,display_order,created_by) VALUES($1,$2,$3,$4,(SELECT COALESCE(MAX(display_order)+1,0) FROM lms_modules WHERE course_id=$1),$5) RETURNING *`,[req.params.courseId,title.trim(),description,status,actorId(req)]); res.status(201).json(result.rows[0])
  } catch { res.status(500).json({message:'Could not create module.'}) } })

router.put('/teacher/modules/:moduleId', staff, async (req,res)=>{ try {if(!await requireResourceOwnership(req,res,'lms_modules',req.params.moduleId))return;const {title,description,status}=req.body; const r=await pool.query(`UPDATE lms_modules SET title=COALESCE($1,title),description=COALESCE($2,description),status=COALESCE($3,status),updated_at=NOW() WHERE id=$4 RETURNING *`,[title,description,status,req.params.moduleId]); if(!r.rows[0])return res.status(404).json({message:'Module not found.'});res.json(r.rows[0])}catch{res.status(500).json({message:'Could not update module.'})} })
router.delete('/teacher/modules/:moduleId', staff, async (req,res)=>{try{if(!await requireResourceOwnership(req,res,'lms_modules',req.params.moduleId))return;const r=await pool.query('DELETE FROM lms_modules WHERE id=$1 RETURNING id',[req.params.moduleId]);if(!r.rows[0])return res.status(404).json({message:'Module not found or contains lessons.'});res.json({success:true})}catch{res.status(409).json({message:'Delete lessons first; module history is protected.'})}})
router.put('/teacher/courses/:courseId/modules/order', staff, async (req,res)=>{const client=await pool.connect();try{if(!await requireCourseOwnership(req,res,req.params.courseId))return;const ids=Array.isArray(req.body.module_ids)?req.body.module_ids.map(Number):[];const current=await client.query('SELECT id FROM lms_modules WHERE course_id=$1 ORDER BY display_order',[req.params.courseId]);if(ids.length!==current.rows.length||new Set(ids).size!==ids.length||!current.rows.every(row=>ids.includes(row.id)))return res.status(400).json({message:'Module order must include every module in this course exactly once.'});await client.query('BEGIN');for(const [index,id] of ids.entries())await client.query('UPDATE lms_modules SET display_order=$1,updated_at=NOW() WHERE id=$2',[index,id]);await client.query('COMMIT');res.json({success:true})}catch(error){await client.query('ROLLBACK');res.status(500).json({message:'Could not reorder modules.'})}finally{client.release()}})

router.post('/teacher/modules/:moduleId/lessons', staff, async (req,res)=>{try{if(!await requireResourceOwnership(req,res,'lms_modules',req.params.moduleId))return;const {title,description='',content='',video_url=null,status='draft'}=req.body;if(!title?.trim())return res.status(400).json({message:'Lesson title is required.'});if(video_url&&!validUrl(video_url))return res.status(400).json({message:'Video URL must be http(s).'});const r=await pool.query(`INSERT INTO lms_lessons(module_id,title,description,content,video_url,status,display_order,created_by) VALUES($1,$2,$3,$4,$5,$6,(SELECT COALESCE(MAX(display_order)+1,0) FROM lms_lessons WHERE module_id=$1),$7) RETURNING *`,[req.params.moduleId,title.trim(),description,cleanHtml(content),video_url,status,actorId(req)]);res.status(201).json(r.rows[0])}catch{res.status(500).json({message:'Could not create lesson.'})}})
router.put('/teacher/lessons/:lessonId', staff, async (req,res)=>{try{if(!await requireResourceOwnership(req,res,'lms_lessons',req.params.lessonId))return;const {title,description,content,video_url,status}=req.body;if(video_url&&!validUrl(video_url))return res.status(400).json({message:'Video URL must be http(s).'});const r=await pool.query(`UPDATE lms_lessons SET title=COALESCE($1,title),description=COALESCE($2,description),content=COALESCE($3,content),video_url=COALESCE($4,video_url),status=COALESCE($5,status),published_at=CASE WHEN COALESCE($5,status)='published' THEN COALESCE(published_at,NOW()) ELSE NULL END,updated_at=NOW() WHERE id=$6 RETURNING *`,[title,description,content===undefined?null:cleanHtml(content),video_url,status,req.params.lessonId]);if(!r.rows[0])return res.status(404).json({message:'Lesson not found.'});res.json(r.rows[0])}catch{res.status(500).json({message:'Could not update lesson.'})}})
router.delete('/teacher/lessons/:lessonId', staff, async(req,res)=>{try{if(!await requireResourceOwnership(req,res,'lms_lessons',req.params.lessonId))return;const r=await pool.query('DELETE FROM lms_lessons WHERE id=$1 RETURNING id',[req.params.lessonId]);if(!r.rows[0])return res.status(404).json({message:'Lesson not found or has progress history.'});res.json({success:true})}catch{res.status(409).json({message:'Lesson progress is preserved; unpublish instead.'})}})
router.put('/teacher/modules/:moduleId/lessons/order', staff, async (req,res)=>{const client=await pool.connect();try{if(!await requireResourceOwnership(req,res,'lms_modules',req.params.moduleId))return;const ids=Array.isArray(req.body.lesson_ids)?req.body.lesson_ids.map(Number):[];const current=await client.query('SELECT id FROM lms_lessons WHERE module_id=$1 ORDER BY display_order',[req.params.moduleId]);if(ids.length!==current.rows.length||new Set(ids).size!==ids.length||!current.rows.every(row=>ids.includes(row.id)))return res.status(400).json({message:'Lesson order must include every lesson in this module exactly once.'});await client.query('BEGIN');for(const [index,id] of ids.entries())await client.query('UPDATE lms_lessons SET display_order=$1,updated_at=NOW() WHERE id=$2',[index,id]);await client.query('COMMIT');res.json({success:true})}catch(error){await client.query('ROLLBACK');res.status(500).json({message:'Could not reorder lessons.'})}finally{client.release()}})
router.post('/teacher/lessons/:lessonId/:state(publish|unpublish)',staff,async(req,res)=>{const client=await pool.connect();try{await client.query('BEGIN');const state=req.params.state==='publish'?'published':'draft';const r=await client.query(`UPDATE lms_lessons l SET status=$1,published_at=CASE WHEN $1='published' THEN NOW() ELSE NULL END,updated_at=NOW() FROM lms_modules m WHERE l.module_id=m.id AND l.id=$2 RETURNING l.*,m.course_id`,[state,req.params.lessonId]);if(!r.rows[0])throw Object.assign(new Error('Lesson not found.'),{status:404});if(!await teacherOwnsCourse(req,r.rows[0].course_id))throw Object.assign(new Error('You are not authorised to manage this course.'),{status:403});if(state==='published')await notifyCourseStudents(client,r.rows[0].course_id,{eventKey:`lesson-published:${r.rows[0].id}`,title:'New lesson published',message:r.rows[0].title,link:'/lms'});await client.query('COMMIT');res.json(r.rows[0])}catch(e){await client.query('ROLLBACK');res.status(e.status||500).json({message:e.message||'Could not change lesson status.'})}finally{client.release()}})
router.post('/teacher/lessons/:lessonId/resources',staff,async(req,res)=>{try{if(!await requireResourceOwnership(req,res,'lms_lessons',req.params.lessonId))return;const {resource_name,resource_url,resource_type}=req.body;if(!resource_name||!resource_type||!validUrl(resource_url))return res.status(400).json({message:'A name, type, and secure http(s) URL are required.'});const r=await pool.query('INSERT INTO lms_lesson_resources(lesson_id,resource_name,resource_url,resource_type,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *',[req.params.lessonId,resource_name,resource_url,resource_type,actorId(req)]);res.status(201).json(r.rows[0])}catch{res.status(500).json({message:'Could not add resource.'})}})
router.put('/teacher/resources/:resourceId',staff,async(req,res)=>{try{const resource=await pool.query('SELECT l.module_id FROM lms_lesson_resources r JOIN lms_lessons l ON l.id=r.lesson_id WHERE r.id=$1',[req.params.resourceId]);if(!resource.rows[0])return res.status(404).json({message:'Resource not found.'});if(!await requireResourceOwnership(req,res,'lms_modules',resource.rows[0].module_id))return;const {resource_name,resource_url,resource_type}=req.body;if(!resource_name||!resource_type||!validUrl(resource_url))return res.status(400).json({message:'A name, type, and secure http(s) URL are required.'});const updated=await pool.query('UPDATE lms_lesson_resources SET resource_name=$1,resource_url=$2,resource_type=$3 WHERE id=$4 RETURNING *',[resource_name,resource_url,resource_type,req.params.resourceId]);res.json(updated.rows[0])}catch{res.status(500).json({message:'Could not update resource.'})}})
router.delete('/teacher/resources/:resourceId',staff,async(req,res)=>{try{const resource=await pool.query('SELECT l.module_id FROM lms_lesson_resources r JOIN lms_lessons l ON l.id=r.lesson_id WHERE r.id=$1',[req.params.resourceId]);if(!resource.rows[0])return res.status(404).json({message:'Resource not found.'});if(!await requireResourceOwnership(req,res,'lms_modules',resource.rows[0].module_id))return;await pool.query('DELETE FROM lms_lesson_resources WHERE id=$1',[req.params.resourceId]);res.json({success:true})}catch{res.status(500).json({message:'Could not remove resource.'})}})

async function studentCourse(req, courseId) { return pool.query(`SELECT c.* FROM lms_course_assignments a JOIN lms_courses c ON c.id=a.course_id WHERE a.student_id=$1 AND c.id=$2 AND c.is_active AND a.status IN ('assigned','in_progress','completed')`,[req.student.id,courseId]) }
router.get('/student/courses/:courseId/content',requireStudent,async(req,res)=>{try{const allowed=await studentCourse(req,req.params.courseId);if(!allowed.rows[0])return res.status(404).json({message:'Course unavailable.'});const modules=await pool.query(`SELECT m.id,m.title,m.description,m.display_order,COALESCE(JSONB_AGG(JSONB_BUILD_OBJECT('id',l.id,'title',l.title,'description',l.description,'display_order',l.display_order,'completed',COALESCE(p.completed,FALSE)) ORDER BY l.display_order) FILTER(WHERE l.id IS NOT NULL),'[]') lessons FROM lms_modules m LEFT JOIN lms_lessons l ON l.module_id=m.id AND l.status='published' LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=$2 WHERE m.course_id=$1 AND m.status='published' GROUP BY m.id ORDER BY m.display_order`,[req.params.courseId,req.student.id]);res.json({course:allowed.rows[0],modules:modules.rows})}catch{res.status(500).json({message:'Could not load learning content.'})}})
router.get('/student/lessons/:lessonId',requireStudent,async(req,res)=>{try{const r=await pool.query(`SELECT l.*,m.title AS module_title,m.course_id,COALESCE(JSONB_AGG(JSONB_BUILD_OBJECT('id',r.id,'resource_name',r.resource_name,'resource_url',r.resource_url,'resource_type',r.resource_type)) FILTER(WHERE r.id IS NOT NULL),'[]') resources FROM lms_lessons l JOIN lms_modules m ON m.id=l.module_id JOIN lms_course_assignments a ON a.course_id=m.course_id JOIN lms_courses c ON c.id=m.course_id LEFT JOIN lms_lesson_resources r ON r.lesson_id=l.id WHERE l.id=$1 AND a.student_id=$2 AND a.status IN ('assigned','in_progress','completed') AND c.is_active AND m.status='published' AND l.status='published' GROUP BY l.id,m.title,m.course_id`,[req.params.lessonId,req.student.id]);if(!r.rows[0])return res.status(404).json({message:'Lesson unavailable.'});res.json(r.rows[0])}catch{res.status(500).json({message:'Could not load lesson.'})}})
router.post('/student/lessons/:lessonId/complete',requireStudent,async(req,res)=>{const client=await pool.connect();try{await client.query('BEGIN');const lesson=await client.query(`SELECT m.course_id,l.module_id FROM lms_lessons l JOIN lms_modules m ON m.id=l.module_id JOIN lms_course_assignments a ON a.course_id=m.course_id JOIN lms_courses c ON c.id=m.course_id WHERE l.id=$1 AND a.student_id=$2 AND a.status IN ('assigned','in_progress','completed') AND c.is_active AND m.status='published' AND l.status='published'`,[req.params.lessonId,req.student.id]);if(!lesson.rows[0])throw Object.assign(new Error('Lesson unavailable.'),{status:404});const x=lesson.rows[0];const r=await client.query(`INSERT INTO lms_lesson_progress(student_id,course_id,module_id,lesson_id,completed,completed_at) VALUES($1,$2,$3,$4,TRUE,NOW()) ON CONFLICT(student_id,lesson_id) DO UPDATE SET completed=TRUE,completed_at=COALESCE(lms_lesson_progress.completed_at,NOW()),last_accessed_at=NOW() RETURNING *`,[req.student.id,x.course_id,x.module_id,req.params.lessonId]);const totals=await client.query(`SELECT COUNT(l.id)::int total,COUNT(p.lesson_id) FILTER(WHERE p.completed)::int completed FROM lms_lessons l JOIN lms_modules m ON m.id=l.module_id LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=$1 WHERE m.course_id=$2 AND m.status='published' AND l.status='published'`,[req.student.id,x.course_id]);if(totals.rows[0].total>0&&totals.rows[0].total===totals.rows[0].completed){await client.query("UPDATE lms_course_assignments SET status='completed',updated_at=NOW() WHERE student_id=$1 AND course_id=$2 AND status IN ('assigned','in_progress')",[req.student.id,x.course_id]);await notifyStudent(client,{studentId:req.student.id,eventKey:`course-completed:${x.course_id}`,title:'Course lessons completed',message:'You have completed every currently published lesson in this course.',link:'/lms/progress'})}await client.query('COMMIT');res.json(r.rows[0])}catch(e){await client.query('ROLLBACK');res.status(e.status||500).json({message:e.message||'Could not update progress.'})}finally{client.release()}})

router.get('/student/dashboard',requireStudent,async(req,res)=>{try{const [courses,assessments,activity]=await Promise.all([
  pool.query(`SELECT ca.id assignment_id,ca.assigned_at,ca.due_at,ca.status,c.id course_id,c.level_number,c.title,c.description,
    COUNT(l.id)::int published_lessons,COUNT(p.lesson_id) FILTER(WHERE p.completed)::int completed_lessons,
    (SELECT l2.id FROM lms_lessons l2 JOIN lms_modules m2 ON m2.id=l2.module_id LEFT JOIN lms_lesson_progress p2 ON p2.lesson_id=l2.id AND p2.student_id=$1 WHERE m2.course_id=c.id AND m2.status='published' AND l2.status='published' AND COALESCE(p2.completed,FALSE)=FALSE ORDER BY m2.display_order,l2.display_order LIMIT 1) next_lesson_id
    FROM lms_course_assignments ca JOIN lms_courses c ON c.id=ca.course_id LEFT JOIN lms_modules m ON m.course_id=c.id AND m.status='published' LEFT JOIN lms_lessons l ON l.module_id=m.id AND l.status='published' LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=$1
    WHERE ca.student_id=$1 AND ca.status IN ('assigned','in_progress','completed') AND c.is_active GROUP BY ca.id,c.id ORDER BY ca.assigned_at DESC`,[req.student.id]),
  pool.query(`SELECT a.id,a.title,a.duration_minutes,a.max_attempts,a.due_at,c.title course_title,COUNT(t.id)::int attempts_used,MAX(t.id) FILTER(WHERE t.status='in_progress') active_attempt_id
    FROM lms_assessments a JOIN lms_courses c ON c.id=a.course_id JOIN lms_course_assignments ca ON ca.course_id=a.course_id LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=$1
    WHERE ca.student_id=$1 AND ca.status IN ('assigned','in_progress','completed') AND c.is_active AND a.status='published' AND (a.starts_at IS NULL OR a.starts_at<=NOW()) AND (a.due_at IS NULL OR a.due_at>=NOW()) AND (NOT EXISTS(SELECT 1 FROM lms_assessment_eligibility e WHERE e.assessment_id=a.id) OR EXISTS(SELECT 1 FROM lms_assessment_eligibility e WHERE e.assessment_id=a.id AND e.student_id=$1)) GROUP BY a.id,c.title ORDER BY a.due_at NULLS LAST LIMIT 6`,[req.student.id]),
  pool.query(`SELECT * FROM (SELECT p.completed_at occurred_at,'lesson' type,l.title,c.title course_title FROM lms_lesson_progress p JOIN lms_lessons l ON l.id=p.lesson_id JOIN lms_courses c ON c.id=p.course_id WHERE p.student_id=$1 AND p.completed UNION ALL SELECT t.submitted_at,'assessment' type,a.title,c.title FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id JOIN lms_courses c ON c.id=a.course_id WHERE t.student_id=$1 AND t.submitted_at IS NOT NULL UNION ALL SELECT t.submitted_at,'result' type,a.title,c.title FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id JOIN lms_courses c ON c.id=a.course_id WHERE t.student_id=$1 AND t.result_released) activity WHERE occurred_at IS NOT NULL ORDER BY occurred_at DESC LIMIT 6`,[req.student.id])
]);res.json({courses:courses.rows,upcoming_assessments:assessments.rows,recent_activity:activity.rows})}catch{res.status(500).json({message:'Could not load LMS dashboard.'})}})

router.post('/teacher/assignments', staff, async (req, res) => {
  const { course_id, student_ids, due_at = null, instructions = '' } = req.body
  if (!Number.isInteger(course_id) || !Array.isArray(student_ids) || !student_ids.length) return res.status(400).json({ message: 'Select a course and at least one student.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    if (!await teacherOwnsCourse(req, course_id)) throw Object.assign(new Error('You are not authorised to manage this course.'), { status: 403 })
    const course = await client.query('SELECT id,title,is_active FROM lms_courses WHERE id=$1 FOR UPDATE', [course_id])
    if (!course.rows[0]) throw Object.assign(new Error('Course not found.'), { status: 404 })
    if (!course.rows[0].is_active) throw Object.assign(new Error('Activate the course before assigning it.'), { status: 409 })
    const created = []
    for (const studentId of [...new Set(student_ids.map(Number))]) {
      const insert = await client.query(`INSERT INTO lms_course_assignments (student_id,course_id,assigned_by,due_at,teacher_instructions)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING *`, [studentId, course_id, actorId(req), due_at, instructions])
      if (insert.rows[0]) { created.push(insert.rows[0]); await notifyStudent(client, { studentId, eventKey: `course-assignment:${insert.rows[0].id}`, title: 'New course assigned', message: `You have been assigned ${course.rows[0].title}.`, link: '/lms' }) }
    }
    await client.query('COMMIT'); res.status(201).json({ assignments: created, skipped: student_ids.length - created.length })
  } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ message: error.message || 'Could not create assignments.' }) } finally { client.release() }
})

router.patch('/teacher/assignments/:id/revoke', staff, async (req, res) => {
  try {
    const result = await pool.query(`UPDATE lms_course_assignments SET status='revoked',revoked_at=NOW(),updated_at=NOW() WHERE id=$1 AND status IN ('assigned','in_progress') RETURNING *`, [req.params.id])
    if (!result.rows[0]) return res.status(404).json({ message: 'Active assignment not found.' })
    res.json(result.rows[0])
  } catch { res.status(500).json({ message: 'Could not revoke assignment.' }) }
})

router.get('/student/me/courses', requireStudent, async (req, res) => {
  try {
    const result = await pool.query(`SELECT a.id AS assignment_id,a.assigned_at,a.due_at,a.status,c.id AS course_id,c.level_number,c.title,c.description,c.instructions
      FROM lms_course_assignments a JOIN lms_courses c ON c.id=a.course_id WHERE a.student_id=$1 AND a.status IN ('assigned','in_progress','completed') AND c.is_active=TRUE ORDER BY a.assigned_at DESC`, [req.student.id])
    res.json(result.rows)
  } catch { res.status(500).json({ message: 'Could not load your courses.' }) }
})

router.get('/student/me/courses/:assignmentId', requireStudent, async (req, res) => {
  try {
    const result = await pool.query(`SELECT a.id AS assignment_id,a.assigned_at,a.due_at,a.status,a.teacher_instructions,c.id AS course_id,c.level_number,c.title,c.description,c.instructions
      FROM lms_course_assignments a JOIN lms_courses c ON c.id=a.course_id WHERE a.id=$1 AND a.student_id=$2 AND a.status IN ('assigned','in_progress','completed') AND c.is_active=TRUE`, [req.params.assignmentId, req.student.id])
    if (!result.rows[0]) return res.status(404).json({ message: 'Course is not assigned or is unavailable.' })
    res.json(result.rows[0])
  } catch { res.status(500).json({ message: 'Could not load course.' }) }
})

router.get('/teacher/questions',staff,async(req,res)=>{try{const {course_id,search='',type='',difficulty=''}=req.query;const p=[];let w='WHERE 1=1';for(const [field,value] of [['course_id',course_id],['question_type',type],['difficulty',difficulty]])if(value){p.push(value);w+=` AND ${field}=$${p.length}`}if(search){p.push(`%${search}%`);w+=` AND prompt ILIKE $${p.length}`}const r=await pool.query(`SELECT id,course_id,prompt,question_type,marks,difficulty,topic,explanation,media_url,options,created_at,updated_at FROM lms_question_bank ${w} ORDER BY updated_at DESC`,p);const allowed=[];for(const item of r.rows)if(await teacherOwnsCourse(req,item.course_id))allowed.push(item);res.json(allowed)}catch{res.status(500).json({message:'Could not load questions.'})}})
router.post('/teacher/questions',staff,async(req,res)=>{try{const {course_id,prompt,question_type,options=[],answer_key={},marks=1,difficulty='medium',topic='',explanation='',media_url=null}=req.body;if(!Number.isInteger(course_id)||!prompt?.trim()||!['mcq','multiple_select','true_false','fill_blank','short_answer','long_answer','numerical'].includes(question_type))return res.status(400).json({message:'Valid course, prompt, and question type are required.'});if(!await requireCourseOwnership(req,res,course_id))return;const r=await pool.query(`INSERT INTO lms_question_bank(course_id,prompt,question_type,options,answer_key,marks,difficulty,topic,explanation,media_url,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,[course_id,prompt.trim(),question_type,JSON.stringify(options),JSON.stringify(answer_key),marks,difficulty,topic,explanation,media_url,actorId(req)]);res.status(201).json(r.rows[0])}catch{res.status(500).json({message:'Could not create question.'})}})
router.put('/teacher/questions/:id',staff,async(req,res)=>{try{const current=await pool.query('SELECT course_id FROM lms_question_bank WHERE id=$1',[req.params.id]);if(!current.rows[0])return res.status(404).json({message:'Question not found.'});if(!await requireCourseOwnership(req,res,current.rows[0].course_id))return;const q=req.body;const r=await pool.query(`UPDATE lms_question_bank SET prompt=COALESCE($1,prompt),options=COALESCE($2,options),answer_key=COALESCE($3,answer_key),marks=COALESCE($4,marks),difficulty=COALESCE($5,difficulty),topic=COALESCE($6,topic),explanation=COALESCE($7,explanation),media_url=COALESCE($8,media_url),updated_at=NOW() WHERE id=$9 RETURNING *`,[q.prompt,q.options&&JSON.stringify(q.options),q.answer_key&&JSON.stringify(q.answer_key),q.marks,q.difficulty,q.topic,q.explanation,q.media_url,req.params.id]);res.json(r.rows[0])}catch{res.status(500).json({message:'Could not update question.'})}})
router.get('/teacher/assessments',staff,async(req,res)=>{try{const r=await pool.query(`SELECT a.*,c.title AS course_title,COUNT(q.id) AS question_count,COALESCE(SUM(q.marks),0) AS total_marks FROM lms_assessments a JOIN lms_courses c ON c.id=a.course_id LEFT JOIN lms_assessment_questions q ON q.assessment_id=a.id GROUP BY a.id,c.title ORDER BY a.created_at DESC`);const allowed=[];for(const item of r.rows)if(await teacherOwnsCourse(req,item.course_id))allowed.push(item);res.json(allowed)}catch{res.status(500).json({message:'Could not load assessments.'})}})
router.post('/teacher/assessments',staff,async(req,res)=>{try{const {course_id,title,description='',instructions='',assessment_type='graded_quiz',duration_minutes=null,max_attempts=1,passing_percentage=50,starts_at=null,due_at=null}=req.body;if(!Number.isInteger(course_id)||!title?.trim())return res.status(400).json({message:'Course and title are required.'});if(!await requireCourseOwnership(req,res,course_id))return;const r=await pool.query(`INSERT INTO lms_assessments(course_id,title,description,instructions,assessment_type,duration_minutes,max_attempts,passing_percentage,starts_at,due_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,[course_id,title.trim(),description,instructions,assessment_type,duration_minutes,max_attempts,passing_percentage,starts_at,due_at,actorId(req)]);res.status(201).json(r.rows[0])}catch{res.status(500).json({message:'Could not create assessment.'})}})
router.get('/teacher/assessments/:id',staff,async(req,res)=>{try{const assessment=await pool.query(`SELECT a.*,COUNT(t.id)::int attempt_count FROM lms_assessments a LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id WHERE a.id=$1 GROUP BY a.id`,[req.params.id]);if(!assessment.rows[0])return res.status(404).json({message:'Assessment not found.'});if(!await requireCourseOwnership(req,res,assessment.rows[0].course_id))return;const questions=await pool.query(`SELECT aq.id,aq.question_id,aq.marks,aq.display_order,aq.question_snapshot - 'answer_key' AS question FROM lms_assessment_questions aq WHERE aq.assessment_id=$1 ORDER BY aq.display_order`,[req.params.id]);res.json({...assessment.rows[0],questions:questions.rows})}catch{res.status(500).json({message:'Could not load assessment.'})}})
router.put('/teacher/assessments/:id',staff,async(req,res)=>{try{const current=await pool.query(`SELECT a.*,COUNT(t.id)::int attempt_count FROM lms_assessments a LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id WHERE a.id=$1 GROUP BY a.id`,[req.params.id]);if(!current.rows[0])return res.status(404).json({message:'Assessment not found.'});if(!await requireCourseOwnership(req,res,current.rows[0].course_id))return;if(current.rows[0].status!=='draft'||current.rows[0].attempt_count>0)return res.status(409).json({message:'Only draft assessments without attempts can be edited.'});const a=req.body;const result=await pool.query(`UPDATE lms_assessments SET title=COALESCE($1,title),description=COALESCE($2,description),instructions=COALESCE($3,instructions),duration_minutes=$4,max_attempts=COALESCE($5,max_attempts),passing_percentage=COALESCE($6,passing_percentage),starts_at=$7,due_at=$8,updated_at=NOW() WHERE id=$9 RETURNING *`,[a.title?.trim()||null,a.description,a.instructions,a.duration_minutes===undefined?current.rows[0].duration_minutes:a.duration_minutes,a.max_attempts,a.passing_percentage,a.starts_at===undefined?current.rows[0].starts_at:a.starts_at,a.due_at===undefined?current.rows[0].due_at:a.due_at,req.params.id]);res.json(result.rows[0])}catch{res.status(500).json({message:'Could not update assessment.'})}})
router.post('/teacher/assessments/:id/questions',staff,async(req,res)=>{try{const {question_id,marks}=req.body;const [assessment,q]=await Promise.all([pool.query('SELECT course_id,status FROM lms_assessments WHERE id=$1',[req.params.id]),pool.query('SELECT * FROM lms_question_bank WHERE id=$1',[question_id])]);if(!assessment.rows[0])return res.status(404).json({message:'Assessment not found.'});if(assessment.rows[0].status!=='draft')return res.status(409).json({message:'Questions can only be changed on draft assessments.'});if(!q.rows[0])return res.status(404).json({message:'Question not found.'});if(assessment.rows[0].course_id!==q.rows[0].course_id)return res.status(409).json({message:'Question must belong to the assessment course.'});if(!await requireCourseOwnership(req,res,assessment.rows[0].course_id))return;const existing=await pool.query('SELECT id FROM lms_assessment_questions WHERE assessment_id=$1 AND question_id=$2',[req.params.id,question_id]);if(existing.rows[0])return res.status(409).json({message:'This question is already attached to the assessment.'});const r=await pool.query(`INSERT INTO lms_assessment_questions(assessment_id,question_id,question_snapshot,marks,display_order) VALUES($1,$2,$3,$4,(SELECT COALESCE(MAX(display_order)+1,0) FROM lms_assessment_questions WHERE assessment_id=$1)) RETURNING *`,[req.params.id,question_id,JSON.stringify(q.rows[0]),marks||q.rows[0].marks]);res.status(201).json(r.rows[0])}catch{res.status(500).json({message:'Could not add question.'})}})
router.delete('/teacher/assessment-questions/:id',staff,async(req,res)=>{try{const current=await pool.query(`SELECT aq.id,a.course_id,a.status FROM lms_assessment_questions aq JOIN lms_assessments a ON a.id=aq.assessment_id WHERE aq.id=$1`,[req.params.id]);if(!current.rows[0])return res.status(404).json({message:'Assessment question not found.'});if(!await requireCourseOwnership(req,res,current.rows[0].course_id))return;if(current.rows[0].status!=='draft')return res.status(409).json({message:'Questions can only be changed on draft assessments.'});await pool.query('DELETE FROM lms_assessment_questions WHERE id=$1',[req.params.id]);res.json({success:true})}catch{res.status(500).json({message:'Could not remove question.'})}})
router.put('/teacher/assessments/:id/questions/order',staff,async(req,res)=>{const client=await pool.connect();try{const assessment=await client.query('SELECT course_id,status FROM lms_assessments WHERE id=$1',[req.params.id]);if(!assessment.rows[0])return res.status(404).json({message:'Assessment not found.'});if(!await requireCourseOwnership(req,res,assessment.rows[0].course_id))return;if(assessment.rows[0].status!=='draft')return res.status(409).json({message:'Questions can only be changed on draft assessments.'});const ids=Array.isArray(req.body.question_ids)?req.body.question_ids.map(Number):[];const current=await client.query('SELECT id FROM lms_assessment_questions WHERE assessment_id=$1',[req.params.id]);if(ids.length!==current.rows.length||new Set(ids).size!==ids.length||!current.rows.every(row=>ids.includes(row.id)))return res.status(400).json({message:'Question order must include every attached question exactly once.'});await client.query('BEGIN');await client.query('UPDATE lms_assessment_questions SET display_order=display_order+1000000 WHERE assessment_id=$1',[req.params.id]);for(const [index,id] of ids.entries())await client.query('UPDATE lms_assessment_questions SET display_order=$1 WHERE id=$2',[index,id]);await client.query('COMMIT');res.json({success:true})}catch{await client.query('ROLLBACK');res.status(500).json({message:'Could not reorder questions.'})}finally{client.release()}})
router.post('/teacher/assessments/:id/publish',staff,async(req,res)=>{const client=await pool.connect();try{await client.query('BEGIN');const current=await client.query('SELECT * FROM lms_assessments WHERE id=$1 FOR UPDATE',[req.params.id]);if(!current.rows[0])throw Object.assign(new Error('Assessment not found.'),{status:404});if(!await teacherOwnsCourse(req,current.rows[0].course_id))throw Object.assign(new Error('You are not authorised to manage this course.'),{status:403});const valid=await client.query('SELECT COUNT(*) FROM lms_assessment_questions WHERE assessment_id=$1',[req.params.id]);if(Number(valid.rows[0].count)===0)throw Object.assign(new Error('Add at least one question before publishing.'),{status:400});const r=await client.query("UPDATE lms_assessments SET status='published',updated_at=NOW() WHERE id=$1 RETURNING *",[req.params.id]);const eligible=await client.query(`SELECT ca.student_id FROM lms_course_assignments ca WHERE ca.course_id=$1 AND ca.status IN ('assigned','in_progress','completed') AND (NOT EXISTS(SELECT 1 FROM lms_assessment_eligibility e WHERE e.assessment_id=$2) OR EXISTS(SELECT 1 FROM lms_assessment_eligibility e WHERE e.assessment_id=$2 AND e.student_id=ca.student_id))`,[r.rows[0].course_id,r.rows[0].id]);for(const row of eligible.rows)await notifyStudent(client,{studentId:row.student_id,eventKey:`assessment-published:${r.rows[0].id}:${row.student_id}`,title:'New assessment available',message:r.rows[0].title,link:'/lms/assessments'});await client.query('COMMIT');res.json(r.rows[0])}catch(e){await client.query('ROLLBACK');res.status(e.status||500).json({message:e.message||'Could not publish assessment.'})}finally{client.release()}})

function grade(snapshot, answer, marks) { const key=snapshot.answer_key||{}; const type=snapshot.question_type; if(['short_answer','long_answer'].includes(type)) return {manual:true}; const value=typeof answer==='string'?answer.trim():answer; if(type==='numerical'){const tolerance=Number(key.tolerance||0);return {correct:Math.abs(Number(value)-Number(key.value))<=tolerance,marks:Number(marks)}} if(type==='multiple_select'){const wanted=[...(key.values||[])].sort().join('|');const given=[...(value||[])].sort().join('|');return {correct:wanted===given,marks:Number(marks)}} const expected=String(key.value??key.answer??'').trim(); return {correct:String(value??'').trim().toLowerCase()===expected.toLowerCase(),marks:Number(marks)} }
async function availableAssessment(studentId, assessmentId) { return pool.query(`SELECT a.* FROM lms_assessments a JOIN lms_course_assignments ca ON ca.course_id=a.course_id JOIN lms_courses c ON c.id=a.course_id WHERE a.id=$1 AND ca.student_id=$2 AND ca.status IN ('assigned','in_progress','completed') AND c.is_active AND a.status='published' AND (a.starts_at IS NULL OR a.starts_at<=NOW()) AND (a.due_at IS NULL OR a.due_at>=NOW()) AND (NOT EXISTS(SELECT 1 FROM lms_assessment_eligibility e WHERE e.assessment_id=a.id) OR EXISTS(SELECT 1 FROM lms_assessment_eligibility e WHERE e.assessment_id=a.id AND e.student_id=$2))`,[assessmentId,studentId]) }
router.get('/student/assessments',requireStudent,async(req,res)=>{try{const r=await pool.query(`SELECT a.id,a.title,a.assessment_type,a.duration_minutes,a.max_attempts,a.due_at,c.title AS course_title,c.level_number,COUNT(q.id) AS question_count,COALESCE(SUM(q.marks),0) AS total_marks,COUNT(t.id) AS attempts FROM lms_assessments a JOIN lms_courses c ON c.id=a.course_id JOIN lms_course_assignments ca ON ca.course_id=a.course_id LEFT JOIN lms_assessment_questions q ON q.assessment_id=a.id LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=$1 WHERE ca.student_id=$1 AND ca.status IN ('assigned','in_progress','completed') AND c.is_active AND a.status='published' GROUP BY a.id,c.title,c.level_number ORDER BY a.due_at NULLS LAST`,[req.student.id]);res.json(r.rows)}catch{res.status(500).json({message:'Could not load assessments.'})}})
router.post('/student/assessments/:id/start',requireStudent,async(req,res)=>{const client=await pool.connect();try{await client.query('BEGIN');const a=await availableAssessment(req.student.id,req.params.id);if(!a.rows[0])throw Object.assign(new Error('Assessment unavailable.'),{status:404});const assessment=a.rows[0];const count=await client.query("SELECT COUNT(*) FROM lms_assessment_attempts_v2 WHERE assessment_id=$1 AND student_id=$2",[assessment.id,req.student.id]);if(Number(count.rows[0].count)>=assessment.max_attempts)throw Object.assign(new Error('Attempt limit reached.'),{status:409});const active=await client.query("SELECT * FROM lms_assessment_attempts_v2 WHERE assessment_id=$1 AND student_id=$2 AND status='in_progress' FOR UPDATE",[assessment.id,req.student.id]);if(active.rows[0]){await client.query('COMMIT');return res.json(active.rows[0])}const r=await client.query(`INSERT INTO lms_assessment_attempts_v2(assessment_id,student_id,attempt_number,expires_at) VALUES($1,$2,$3,CASE WHEN $4::integer IS NULL THEN NULL ELSE NOW()+($4::text||' minutes')::interval END) RETURNING *`,[assessment.id,req.student.id,Number(count.rows[0].count)+1,assessment.duration_minutes]);await client.query('COMMIT');res.status(201).json(r.rows[0])}catch(e){await client.query('ROLLBACK');res.status(e.status||500).json({message:e.message||'Could not start attempt.'})}finally{client.release()}})
router.get('/student/attempts/:id',requireStudent,async(req,res)=>{try{const a=await pool.query(`SELECT t.*,a.title,a.instructions FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE t.id=$1 AND t.student_id=$2`,[req.params.id,req.student.id]);if(!a.rows[0])return res.status(404).json({message:'Attempt unavailable.'});const qs=await pool.query(`SELECT q.id,q.question_snapshot - 'answer_key' AS question,q.marks,r.answer FROM lms_assessment_questions q LEFT JOIN lms_assessment_responses r ON r.assessment_question_id=q.id AND r.attempt_id=$1 WHERE q.assessment_id=$2 ORDER BY q.display_order`,[req.params.id,a.rows[0].assessment_id]);res.json({...a.rows[0],questions:qs.rows})}catch{res.status(500).json({message:'Could not load attempt.'})}})
router.put('/student/attempts/:id/answers',requireStudent,async(req,res)=>{try{const {assessment_question_id,answer}=req.body;const a=await pool.query("SELECT * FROM lms_assessment_attempts_v2 WHERE id=$1 AND student_id=$2 AND status='in_progress' AND (expires_at IS NULL OR expires_at>NOW())",[req.params.id,req.student.id]);if(!a.rows[0])return res.status(409).json({message:'Attempt is closed or expired.'});const q=await pool.query('SELECT id FROM lms_assessment_questions WHERE id=$1 AND assessment_id=$2',[assessment_question_id,a.rows[0].assessment_id]);if(!q.rows[0])return res.status(404).json({message:'Question unavailable.'});const r=await pool.query(`INSERT INTO lms_assessment_responses(attempt_id,assessment_question_id,answer) VALUES($1,$2,$3) ON CONFLICT(attempt_id,assessment_question_id) DO UPDATE SET answer=EXCLUDED.answer RETURNING *`,[req.params.id,assessment_question_id,JSON.stringify(answer)]);res.json(r.rows[0])}catch{res.status(500).json({message:'Could not save answer.'})}})
router.post('/student/attempts/:id/submit',requireStudent,async(req,res)=>{const client=await pool.connect();try{await client.query('BEGIN');const a=await client.query("SELECT * FROM lms_assessment_attempts_v2 WHERE id=$1 AND student_id=$2 FOR UPDATE",[req.params.id,req.student.id]);if(!a.rows[0])throw Object.assign(new Error('Attempt unavailable.'),{status:404});if(a.rows[0].status!=='in_progress')throw Object.assign(new Error('Attempt was already submitted.'),{status:409});const qs=await client.query(`SELECT q.*,r.id response_id,r.answer FROM lms_assessment_questions q LEFT JOIN lms_assessment_responses r ON r.assessment_question_id=q.id AND r.attempt_id=$1 WHERE q.assessment_id=$2`,[req.params.id,a.rows[0].assessment_id]);let score=0,manual=false,total=0;for(const q of qs.rows){total+=Number(q.marks);const g=grade(q.question_snapshot,q.answer,q.marks);if(g.manual){manual=true;await client.query('UPDATE lms_assessment_responses SET needs_manual_grading=TRUE WHERE id=$1',[q.response_id])}else{const awarded=g.correct?g.marks:0;score+=awarded;await client.query('UPDATE lms_assessment_responses SET is_correct=$1,awarded_marks=$2 WHERE id=$3',[g.correct,awarded,q.response_id])}}const pct=total?Math.round(score/total*10000)/100:0;const status=manual?'pending_manual_grading':'evaluated';await client.query(`UPDATE lms_assessment_attempts_v2 SET status=$1,submitted_at=NOW(),score=$2,total_marks=$3,percentage=$4,passed=$5 WHERE id=$6`,[status,score,total,pct,pct>=50,req.params.id]);await client.query('COMMIT');res.json({status,score,total_marks:total,percentage:pct})}catch(e){await client.query('ROLLBACK');res.status(e.status||500).json({message:e.message||'Could not submit attempt.'})}finally{client.release()}})

router.get('/teacher/assessments/:id/submissions',staff,async(req,res)=>{try{const assessment=await pool.query('SELECT course_id FROM lms_assessments WHERE id=$1',[req.params.id]);if(!assessment.rows[0])return res.status(404).json({message:'Assessment not found.'});if(!await requireCourseOwnership(req,res,assessment.rows[0].course_id))return;const r=await pool.query(`SELECT t.*,s.name student_name,a.title assessment_title,c.title course_title FROM lms_assessment_attempts_v2 t JOIN students s ON s.id=t.student_id JOIN lms_assessments a ON a.id=t.assessment_id JOIN lms_courses c ON c.id=a.course_id WHERE t.assessment_id=$1 ORDER BY t.submitted_at DESC`,[req.params.id]);res.json(r.rows)}catch{res.status(500).json({message:'Could not load submissions.'})}})
router.post('/teacher/attempts/:id/grade',staff,async(req,res)=>{const client=await pool.connect();try{await client.query('BEGIN');const {responses=[],feedback=''}=req.body;const attempt=await client.query('SELECT t.*,a.course_id FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE t.id=$1 FOR UPDATE',[req.params.id]);if(!attempt.rows[0])throw Object.assign(new Error('Attempt not found.'),{status:404});if(!await teacherOwnsCourse(req,attempt.rows[0].course_id))throw Object.assign(new Error('You are not authorised to manage this course.'),{status:403});for(const item of responses){const q=await client.query(`SELECT aq.marks FROM lms_assessment_responses r JOIN lms_assessment_questions aq ON aq.id=r.assessment_question_id WHERE r.id=$1 AND r.attempt_id=$2`,[item.response_id,req.params.id]);if(!q.rows[0]||Number(item.awarded_marks)<0||Number(item.awarded_marks)>Number(q.rows[0].marks))throw Object.assign(new Error('Invalid manual mark.'),{status:400});await client.query('UPDATE lms_assessment_responses SET awarded_marks=$1,feedback=$2,needs_manual_grading=FALSE,graded_by=$3,graded_at=NOW() WHERE id=$4',[item.awarded_marks,item.feedback||'',actorId(req),item.response_id])}const totals=await client.query(`SELECT COALESCE(SUM(awarded_marks),0) score,COALESCE(SUM(q.marks),0) total,BOOL_OR(r.needs_manual_grading) pending FROM lms_assessment_responses r JOIN lms_assessment_questions q ON q.id=r.assessment_question_id WHERE r.attempt_id=$1`,[req.params.id]);if(totals.rows[0].pending)throw Object.assign(new Error('All descriptive responses must be graded.'),{status:409});const x=totals.rows[0],pct=x.total?Math.round(Number(x.score)/Number(x.total)*10000)/100:0;const out=await client.query(`UPDATE lms_assessment_attempts_v2 SET status='evaluated',score=$1,total_marks=$2,percentage=$3,passed=$4,feedback=$5 WHERE id=$6 RETURNING *`,[x.score,x.total,pct,pct>=50,feedback,req.params.id]);await client.query('COMMIT');res.json(out.rows[0])}catch(e){await client.query('ROLLBACK');res.status(e.status||500).json({message:e.message||'Could not save grades.'})}finally{client.release()}})
router.post('/teacher/attempts/:id/release-result',staff,async(req,res)=>{const client=await pool.connect();try{await client.query('BEGIN');const attempt=await client.query(`SELECT t.*,a.course_id,a.title FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE t.id=$1 FOR UPDATE`,[req.params.id]);if(!attempt.rows[0])throw Object.assign(new Error('Attempt not found.'),{status:404});if(!await teacherOwnsCourse(req,attempt.rows[0].course_id))throw Object.assign(new Error('You are not authorised to manage this course.'),{status:403});if(attempt.rows[0].status!=='evaluated')throw Object.assign(new Error('Evaluate the attempt before release.'),{status:409});const r=await client.query('UPDATE lms_assessment_attempts_v2 SET result_released=TRUE WHERE id=$1 RETURNING *',[req.params.id]);await notifyStudent(client,{studentId:attempt.rows[0].student_id,eventKey:`result-released:${attempt.rows[0].id}`,title:'Assessment result released',message:`Your result for ${attempt.rows[0].title} is ready.`,link:'/lms/results'});await client.query('COMMIT');res.json(r.rows[0])}catch(e){await client.query('ROLLBACK');res.status(e.status||500).json({message:e.message||'Could not release result.'})}finally{client.release()}})
router.get('/student/results',requireStudent,async(req,res)=>{try{const r=await pool.query(`SELECT t.id,t.score,t.total_marks,t.percentage,t.passed,t.submitted_at,t.feedback,a.title,c.title course_title FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id JOIN lms_courses c ON c.id=a.course_id WHERE t.student_id=$1 AND t.result_released=TRUE ORDER BY t.submitted_at DESC`,[req.student.id]);res.json(r.rows)}catch{res.status(500).json({message:'Could not load results.'})}})

router.get('/teacher/gradebook/:courseId',staff,async(req,res)=>{try{if(!await teacherOwnsCourse(req,req.params.courseId))return res.status(403).json({message:'You are not authorised to manage this course.'});const r=await pool.query(`SELECT s.id,s.name,s.username,COALESCE(AVG(t.percentage) FILTER(WHERE t.status='evaluated'),NULL) average_percentage,COUNT(t.id) FILTER(WHERE t.status='pending_manual_grading') pending_evaluations,COUNT(t.id) FILTER(WHERE t.result_released) released_results FROM students s JOIN lms_course_assignments ca ON ca.student_id=s.id LEFT JOIN lms_assessments a ON a.course_id=ca.course_id AND a.status='published' LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=s.id WHERE ca.course_id=$1 AND ca.status IN ('assigned','in_progress','completed') GROUP BY s.id ORDER BY s.name`,[req.params.courseId]);res.json(r.rows)}catch{res.status(500).json({message:'Could not load gradebook.'})}})
router.get('/student/progress',requireStudent,async(req,res)=>{try{const r=await pool.query(`SELECT c.id,c.title,COUNT(DISTINCT l.id) FILTER(WHERE l.status='published') lessons,COUNT(DISTINCT p.lesson_id) FILTER(WHERE p.completed) completed_lessons,AVG(t.percentage) FILTER(WHERE t.result_released) average_score FROM lms_course_assignments ca JOIN lms_courses c ON c.id=ca.course_id LEFT JOIN lms_modules m ON m.course_id=c.id AND m.status='published' LEFT JOIN lms_lessons l ON l.module_id=m.id AND l.status='published' LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=$1 LEFT JOIN lms_assessments a ON a.course_id=c.id LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=$1 WHERE ca.student_id=$1 AND ca.status IN ('assigned','in_progress','completed') GROUP BY c.id`,[req.student.id]);res.json(r.rows)}catch{res.status(500).json({message:'Could not load progress.'})}})
router.post('/teacher/announcements',staff,async(req,res)=>{try{const {course_id,title,message,expires_at=null}=req.body;if(!Number.isInteger(course_id)||!title?.trim()||!message?.trim())return res.status(400).json({message:'Course, title, and message are required.'});if(!await teacherOwnsCourse(req,course_id))return res.status(403).json({message:'You are not authorised to manage this course.'});const a=await pool.query(`INSERT INTO lms_announcements(course_id,title,message,status,expires_at,created_by) VALUES($1,$2,$3,'draft',$4,$5) RETURNING *`,[course_id,title.trim(),cleanHtml(message),expires_at,actorId(req)]);res.status(201).json(a.rows[0])}catch{res.status(500).json({message:'Could not create announcement.'})}})
router.get('/student/announcements',requireStudent,async(req,res)=>{try{const r=await pool.query(`SELECT a.*,c.title course_title,ar.read_at FROM lms_announcement_recipients ar JOIN lms_announcements a ON a.id=ar.announcement_id JOIN lms_courses c ON c.id=a.course_id WHERE ar.student_id=$1 AND a.status='published' AND (a.expires_at IS NULL OR a.expires_at>NOW()) ORDER BY a.published_at DESC`,[req.student.id]);res.json(r.rows)}catch{res.status(500).json({message:'Could not load announcements.'})}})
router.post('/student/announcements/:id/read',requireStudent,async(req,res)=>{try{await pool.query('UPDATE lms_announcement_recipients SET read_at=NOW() WHERE announcement_id=$1 AND student_id=$2',[req.params.id,req.student.id]);res.json({success:true})}catch{res.status(500).json({message:'Could not update announcement.'})}})
router.get('/student/notifications',requireStudent,async(req,res)=>{try{const r=await pool.query('SELECT * FROM lms_notifications WHERE student_id=$1 ORDER BY created_at DESC LIMIT 50',[req.student.id]);res.json(r.rows)}catch{res.status(500).json({message:'Could not load notifications.'})}})
router.post('/student/notifications/read-all',requireStudent,async(req,res)=>{try{await pool.query('UPDATE lms_notifications SET read_at=NOW() WHERE student_id=$1 AND read_at IS NULL',[req.student.id]);res.json({success:true})}catch{res.status(500).json({message:'Could not update notifications.'})}})
router.get('/student/calendar',requireStudent,async(req,res)=>{try{const {from,to}=req.query;const r=await pool.query(`SELECT 'event' type,e.id,e.title,e.starts_at,e.ends_at,c.title course_title FROM lms_calendar_events e JOIN lms_courses c ON c.id=e.course_id JOIN lms_course_assignments ca ON ca.course_id=c.id WHERE ca.student_id=$1 AND ca.status IN ('assigned','in_progress','completed') AND ($2::timestamptz IS NULL OR e.starts_at>=$2) AND ($3::timestamptz IS NULL OR e.starts_at<=$3) UNION ALL SELECT 'assessment',a.id,a.title,COALESCE(a.starts_at,a.created_at),a.due_at,c.title FROM lms_assessments a JOIN lms_courses c ON c.id=a.course_id JOIN lms_course_assignments ca ON ca.course_id=c.id WHERE ca.student_id=$1 AND ca.status IN ('assigned','in_progress','completed') AND a.status='published' ORDER BY starts_at`,[req.student.id,from||null,to||null]);res.json(r.rows)}catch{res.status(500).json({message:'Could not load calendar.'})}})
router.post('/teacher/calendar',staff,async(req,res)=>{try{const {course_id,title,description='',starts_at,ends_at=null}=req.body;if(!course_id||!title||!starts_at)return res.status(400).json({message:'Course, title, and start time are required.'});if(ends_at&&new Date(ends_at)<new Date(starts_at))return res.status(400).json({message:'End time cannot be before the start time.'});const allowed=await teacherOwnsCourse(req,course_id);if(!allowed)return res.status(403).json({message:'You are not authorised to manage this course.'});const r=await pool.query('INSERT INTO lms_calendar_events(course_id,title,description,starts_at,ends_at,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[course_id,title.trim(),cleanHtml(description),starts_at,ends_at,actorId(req)]);res.status(201).json(r.rows[0])}catch{res.status(500).json({message:'Could not create calendar event.'})}})

// Stage 5C management endpoints.  They deliberately use the existing LMS tables
// and course assignments; no legacy student data is copied or inferred.
async function teacherOwnsCourse(req, courseId) {
  if (req.teacher?.role === 'admin') return true
  const course = await pool.query('SELECT level_number FROM lms_courses WHERE id=$1', [courseId])
  if (!course.rows[0]) return false
  const levels = req.teacher?.levels || []
  const level = course.rows[0].level_number
  return levels.includes(String(level)) || levels.includes(`Level ${level}`) || levels.includes(`L${level}`)
}

async function requireCourseOwnership(req, res, courseId) {
  if (await teacherOwnsCourse(req, courseId)) return true
  res.status(403).json({ message: 'You are not authorised to manage this course.' })
  return false
}

async function requireResourceOwnership(req, res, resource, id) {
  const queries = {
    lms_modules: 'SELECT course_id FROM lms_modules WHERE id=$1',
    lms_lessons: 'SELECT m.course_id FROM lms_lessons l JOIN lms_modules m ON m.id=l.module_id WHERE l.id=$1',
  }
  const result = await pool.query(queries[resource], [id])
  if (!result.rows[0]) {
    res.status(404).json({ message: 'Resource not found.' })
    return false
  }
  return requireCourseOwnership(req, res, result.rows[0].course_id)
}

async function notifyStudent(client, { studentId, eventKey, title, message, link = null }) {
  await client.query(`INSERT INTO lms_notifications(student_id,event_key,title,message,link)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_key) DO NOTHING`, [studentId, eventKey, title, message, link])
}

async function notifyCourseStudents(client, courseId, event, exceptStudentId = null) {
  const recipients = await client.query(`SELECT student_id FROM lms_course_assignments
    WHERE course_id=$1 AND status IN ('assigned','in_progress','completed')`, [courseId])
  for (const row of recipients.rows) {
    if (row.student_id !== exceptStudentId) await notifyStudent(client, { ...event, studentId: row.student_id, eventKey: `${event.eventKey}:${row.student_id}` })
  }
}

router.get('/teacher/announcements', staff, async (req, res) => {
  try {
    const rows = await pool.query(`SELECT a.*, c.title AS course_title,
      COUNT(ar.student_id) AS recipients, COUNT(ar.student_id) FILTER (WHERE ar.read_at IS NOT NULL) AS reads
      FROM lms_announcements a JOIN lms_courses c ON c.id=a.course_id
      LEFT JOIN lms_announcement_recipients ar ON ar.announcement_id=a.id
      GROUP BY a.id,c.title ORDER BY a.created_at DESC`)
    const allowed = []
    for (const item of rows.rows) if (await teacherOwnsCourse(req, item.course_id)) allowed.push(item)
    res.json(allowed)
  } catch { res.status(500).json({ message: 'Could not load announcements.' }) }
})

router.post('/teacher/announcements/:id/publish', staff, async (req, res) => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const current = await client.query('SELECT * FROM lms_announcements WHERE id=$1 FOR UPDATE', [req.params.id])
    if (!current.rows[0]) throw Object.assign(new Error('Announcement not found.'), { status: 404 })
    if (!await teacherOwnsCourse(req, current.rows[0].course_id)) throw Object.assign(new Error('You are not authorised to manage this course.'), { status: 403 })
    const item = current.rows[0]
    const published = await client.query(`UPDATE lms_announcements SET status='published',published_at=COALESCE(published_at,NOW()),updated_at=NOW()
      WHERE id=$1 RETURNING *`, [item.id])
    await client.query(`INSERT INTO lms_announcement_recipients(announcement_id,student_id)
      SELECT $1,student_id FROM lms_course_assignments WHERE course_id=$2 AND status IN ('assigned','in_progress','completed') ON CONFLICT DO NOTHING`, [item.id, item.course_id])
    await notifyCourseStudents(client, item.course_id, { eventKey: `announcement:${item.id}`, title: 'New course announcement', message: item.title, link: '/lms/updates' })
    await client.query('COMMIT')
    res.json(published.rows[0])
  } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ message: error.message || 'Could not publish announcement.' }) } finally { client.release() }
})

router.patch('/teacher/announcements/:id', staff, async (req, res) => {
  try {
    const current = await pool.query('SELECT * FROM lms_announcements WHERE id=$1', [req.params.id])
    if (!current.rows[0]) return res.status(404).json({ message: 'Announcement not found.' })
    if (current.rows[0].status !== 'draft') return res.status(409).json({ message: 'Only draft announcements can be edited.' })
    if (!await teacherOwnsCourse(req, current.rows[0].course_id)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const { title, message, expires_at } = req.body
    const out = await pool.query(`UPDATE lms_announcements SET title=COALESCE($1,title),message=COALESCE($2,message),expires_at=$3,updated_at=NOW()
      WHERE id=$4 RETURNING *`, [title?.trim() || null, message === undefined ? null : cleanHtml(message), expires_at || null, req.params.id])
    res.json(out.rows[0])
  } catch { res.status(500).json({ message: 'Could not update announcement.' }) }
})

router.get('/teacher/calendar', staff, async (req, res) => {
  try {
    const { from = null, to = null } = req.query
    const rows = await pool.query(`SELECT e.*,c.title AS course_title FROM lms_calendar_events e JOIN lms_courses c ON c.id=e.course_id
      WHERE ($1::timestamptz IS NULL OR e.starts_at >= $1) AND ($2::timestamptz IS NULL OR e.starts_at <= $2) ORDER BY e.starts_at`, [from, to])
    const allowed = []
    for (const item of rows.rows) if (await teacherOwnsCourse(req, item.course_id)) allowed.push(item)
    res.json(allowed)
  } catch { res.status(500).json({ message: 'Could not load calendar events.' }) }
})

router.patch('/teacher/calendar/:id', staff, async (req, res) => {
  try {
    const current = await pool.query('SELECT * FROM lms_calendar_events WHERE id=$1', [req.params.id])
    if (!current.rows[0]) return res.status(404).json({ message: 'Calendar event not found.' })
    if (!await teacherOwnsCourse(req, current.rows[0].course_id)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const { title, description, starts_at, ends_at } = req.body
    const start = starts_at || current.rows[0].starts_at
    const end = ends_at === undefined ? current.rows[0].ends_at : ends_at
    if (end && new Date(end) < new Date(start)) return res.status(400).json({ message: 'End time cannot be before the start time.' })
    const out = await pool.query(`UPDATE lms_calendar_events SET title=COALESCE($1,title),description=COALESCE($2,description),starts_at=COALESCE($3,starts_at),ends_at=$4 WHERE id=$5 RETURNING *`, [title?.trim() || null, description === undefined ? null : cleanHtml(description), starts_at || null, end, req.params.id])
    res.json(out.rows[0])
  } catch { res.status(500).json({ message: 'Could not update calendar event.' }) }
})

router.delete('/teacher/calendar/:id', staff, async (req, res) => {
  try {
    const current = await pool.query('SELECT * FROM lms_calendar_events WHERE id=$1', [req.params.id])
    if (!current.rows[0]) return res.status(404).json({ message: 'Calendar event not found.' })
    if (!await teacherOwnsCourse(req, current.rows[0].course_id)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    await pool.query('DELETE FROM lms_calendar_events WHERE id=$1', [req.params.id])
    res.status(204).end()
  } catch { res.status(500).json({ message: 'Could not delete calendar event.' }) }
})

router.get('/student/notifications/unread-count', requireStudent, async (req, res) => {
  try { const result = await pool.query('SELECT COUNT(*)::int AS count FROM lms_notifications WHERE student_id=$1 AND read_at IS NULL', [req.student.id]); res.json(result.rows[0]) }
  catch { res.status(500).json({ message: 'Could not load notification count.' }) }
})

router.post('/student/notifications/:id/read', requireStudent, async (req, res) => {
  try { const result = await pool.query('UPDATE lms_notifications SET read_at=NOW() WHERE id=$1 AND student_id=$2 RETURNING id', [req.params.id, req.student.id]); if (!result.rows[0]) return res.status(404).json({ message: 'Notification not found.' }); res.json({ success: true }) }
  catch { res.status(500).json({ message: 'Could not update notification.' }) }
})

router.get('/teacher/analytics/:courseId', staff, async (req, res) => {
  try {
    if (!await teacherOwnsCourse(req, req.params.courseId)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const result = await pool.query(`SELECT
      (SELECT COUNT(*)::int FROM lms_course_assignments WHERE course_id=$1 AND status IN ('assigned','in_progress','completed')) AS assigned_students,
      (SELECT COUNT(*)::int FROM lms_lessons l JOIN lms_modules m ON m.id=l.module_id WHERE m.course_id=$1 AND l.status='published' AND m.status='published') AS published_lessons,
      (SELECT COUNT(*)::int FROM lms_assessments WHERE course_id=$1 AND status='published') AS published_assessments,
      (SELECT COUNT(*)::int FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE a.course_id=$1 AND t.status='pending_manual_grading') AS pending_evaluations,
      (SELECT AVG(t.percentage) FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE a.course_id=$1 AND t.result_released) AS released_average,
      (SELECT COUNT(DISTINCT p.student_id)::int FROM lms_lesson_progress p JOIN lms_lessons l ON l.id=p.lesson_id JOIN lms_modules m ON m.id=l.module_id WHERE m.course_id=$1 AND p.completed) AS students_with_completed_lessons`, [req.params.courseId])
    res.json(result.rows[0])
  } catch { res.status(500).json({ message: 'Could not load course analytics.' }) }
})

// Course performance is intentionally derived from explicit LMS assignments only.
// It is shared by the admin and teacher course views; requireCourseOwnership keeps
// a teacher from discovering another teacher's students or assessment results.
router.get('/teacher/courses/:courseId/performance', staff, async (req, res) => {
  try {
    if (!await requireCourseOwnership(req, res, req.params.courseId)) return
    const course = await pool.query('SELECT id,title,level_number,is_active FROM lms_courses WHERE id=$1', [req.params.courseId])
    if (!course.rows[0]) return res.status(404).json({ message: 'Course not found.' })
    const metrics = await pool.query(`SELECT
      (SELECT COUNT(*)::int FROM lms_course_assignments WHERE course_id=$1 AND status IN ('assigned','in_progress','completed')) assigned_students,
      (SELECT COUNT(DISTINCT p.student_id)::int FROM lms_lesson_progress p WHERE p.course_id=$1) students_with_activity,
      (SELECT COUNT(*)::int FROM lms_modules WHERE course_id=$1 AND status='published') published_modules,
      (SELECT COUNT(*)::int FROM lms_lessons l JOIN lms_modules m ON m.id=l.module_id WHERE m.course_id=$1 AND m.status='published' AND l.status='published') published_lessons,
      (SELECT COUNT(*)::int FROM lms_lesson_progress WHERE course_id=$1 AND completed) completed_lessons,
      (SELECT COUNT(*)::int FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE a.course_id=$1 AND t.submitted_at IS NOT NULL) assessment_participation,
      (SELECT AVG(t.percentage) FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE a.course_id=$1 AND t.result_released) released_average,
      (SELECT COUNT(*)::int FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE a.course_id=$1 AND t.status='pending_manual_grading') pending_grading`, [req.params.courseId])
    const students = await pool.query(`SELECT s.id,s.name,s.username,ca.status assignment_status,ca.assigned_at,
      COUNT(DISTINCT l.id) FILTER (WHERE l.status='published')::int AS published_lessons,
      COUNT(DISTINCT p.lesson_id) FILTER (WHERE p.completed)::int AS completed_lessons,
      AVG(t.percentage) FILTER (WHERE t.result_released) AS released_average,
      COUNT(DISTINCT t.id) FILTER (WHERE t.submitted_at IS NOT NULL)::int AS submitted_attempts,
      COUNT(DISTINCT t.id) FILTER (WHERE t.status='pending_manual_grading')::int AS pending_grading
      FROM lms_course_assignments ca JOIN students s ON s.id=ca.student_id
      LEFT JOIN lms_modules m ON m.course_id=ca.course_id AND m.status='published'
      LEFT JOIN lms_lessons l ON l.module_id=m.id AND l.status='published'
      LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=s.id
      LEFT JOIN lms_assessments a ON a.course_id=ca.course_id AND a.status='published'
      LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=s.id
      WHERE ca.course_id=$1 AND ca.status IN ('assigned','in_progress','completed')
      GROUP BY s.id,ca.id ORDER BY s.name`, [req.params.courseId])
    const assessments = await pool.query(`SELECT a.id,a.title,a.status,
      COUNT(t.id) FILTER (WHERE t.submitted_at IS NOT NULL)::int AS submissions,
      COUNT(t.id) FILTER (WHERE t.status='pending_manual_grading')::int AS pending_grading,
      AVG(t.percentage) FILTER (WHERE t.result_released) AS released_average
      FROM lms_assessments a LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id
      WHERE a.course_id=$1 GROUP BY a.id ORDER BY a.created_at DESC`, [req.params.courseId])
    const distribution = await pool.query(`SELECT
      CASE WHEN t.percentage < 50 THEN 'Below 50%' WHEN t.percentage < 70 THEN '50–69%' WHEN t.percentage < 85 THEN '70–84%' ELSE '85–100%' END AS band,
      COUNT(*)::int AS count
      FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id
      WHERE a.course_id=$1 AND t.result_released GROUP BY band ORDER BY band`, [req.params.courseId])
    res.json({ course: course.rows[0], metrics: metrics.rows[0], students: students.rows, assessments: assessments.rows, score_distribution: distribution.rows })
  } catch (error) {
    console.error('[lms course performance]', error)
    res.status(500).json({ message: 'Could not load course performance.' })
  }
})

const safeCell = value => { const text = String(value ?? ''); return /^[=+\-@]/.test(text) ? `'${text}` : text }
const csvCell = value => `"${safeCell(value).replaceAll('"', '""')}"`
const pdfText = value => String(value ?? '').replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7E]/g, '?')
function simplePdf(title, subtitle, rows) {
  const lines = [title, subtitle, '', 'Student | Status | Lessons | Released average | Pending grading', ...rows.map(row => `${row.name} | ${row.assignment_status} | ${row.completed_lessons}/${row.published_lessons} | ${row.released_average == null ? '—' : `${Number(row.released_average).toFixed(1)}%`} | ${row.pending_evaluations}`)]
  const pages = []; for (let i = 0; i < lines.length; i += 42) pages.push(lines.slice(i, i + 42))
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`]
  pages.forEach((page, index) => { const content = `BT /F1 10 Tf 48 790 Td ${page.map((line, n) => `${n ? '0 -17 Td ' : ''}(${pdfText(line)}) Tj`).join('\n')} ET`; const pageId = 3 + index * 3; objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${pageId + 1} 0 R >> >> /Contents ${pageId + 2} 0 R >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`) })
  let output = '%PDF-1.4\n'; const offsets = [0]; objects.forEach((object, i) => { offsets.push(Buffer.byteLength(output)); output += `${i + 1} 0 obj\n${object}\nendobj\n` }); const start = Buffer.byteLength(output); output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(x => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`; return Buffer.from(output)
}
router.get('/teacher/reports/course/:courseId.csv', staff, async (req, res) => {
  try {
    if (!await teacherOwnsCourse(req, req.params.courseId)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const report = await pool.query(`SELECT s.id,s.name,s.username,ca.status assignment_status,
      COUNT(DISTINCT l.id) FILTER(WHERE l.status='published') published_lessons,
      COUNT(DISTINCT p.lesson_id) FILTER(WHERE p.completed) completed_lessons,
      AVG(t.percentage) FILTER(WHERE t.result_released) released_average,
      COUNT(DISTINCT t.id) FILTER(WHERE t.status='pending_manual_grading') pending_evaluations
      FROM lms_course_assignments ca JOIN students s ON s.id=ca.student_id
      LEFT JOIN lms_modules m ON m.course_id=ca.course_id AND m.status='published'
      LEFT JOIN lms_lessons l ON l.module_id=m.id
      LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=s.id
      LEFT JOIN lms_assessments a ON a.course_id=ca.course_id
      LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=s.id
      WHERE ca.course_id=$1 AND ca.status IN ('assigned','in_progress','completed') GROUP BY s.id,ca.status ORDER BY s.name`, [req.params.courseId])
    const heading = ['Student ID','Student name','Username','Assignment status','Published lessons','Completed lessons','Released average (%)','Pending evaluations']
    const body = report.rows.map(row => [row.id,row.name,row.username,row.assignment_status,row.published_lessons,row.completed_lessons,row.released_average,row.pending_evaluations].map(csvCell).join(','))
    res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="brainmantra-course-${req.params.courseId}-progress.csv"`)
    res.send(`\uFEFF${heading.map(csvCell).join(',')}\n${body.join('\n')}\n`)
  } catch { res.status(500).json({ message: 'Could not create report.' }) }
})

router.get('/teacher/reports/course/:courseId.xlsx', staff, async (req, res) => {
  try {
    if (!await teacherOwnsCourse(req, req.params.courseId)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const report = await pool.query(`SELECT s.id,s.name,s.username,ca.status assignment_status,
      COUNT(DISTINCT l.id) FILTER(WHERE l.status='published') published_lessons,
      COUNT(DISTINCT p.lesson_id) FILTER(WHERE p.completed) completed_lessons,
      AVG(t.percentage) FILTER(WHERE t.result_released) released_average,
      COUNT(DISTINCT t.id) FILTER(WHERE t.status='pending_manual_grading') pending_evaluations
      FROM lms_course_assignments ca JOIN students s ON s.id=ca.student_id
      LEFT JOIN lms_modules m ON m.course_id=ca.course_id AND m.status='published'
      LEFT JOIN lms_lessons l ON l.module_id=m.id
      LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=s.id
      LEFT JOIN lms_assessments a ON a.course_id=ca.course_id
      LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=s.id
      WHERE ca.course_id=$1 AND ca.status IN ('assigned','in_progress','completed') GROUP BY s.id,ca.status ORDER BY s.name`, [req.params.courseId])
    const rows = report.rows.map(row => ({ 'Student ID': row.id, 'Student name': safeCell(row.name), Username: safeCell(row.username), 'Assignment status': row.assignment_status, 'Published lessons': Number(row.published_lessons), 'Completed lessons': Number(row.completed_lessons), 'Released average (%)': row.released_average === null ? null : Number(row.released_average), 'Pending evaluations': Number(row.pending_evaluations) }))
    const sheet = XLSX.utils.json_to_sheet(rows, { header: ['Student ID','Student name','Username','Assignment status','Published lessons','Completed lessons','Released average (%)','Pending evaluations'] })
    sheet['!cols'] = [12, 26, 20, 18, 18, 18, 22, 21].map(wch => ({ wch }))
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Student progress')
    const contents = XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true })
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.setHeader('Content-Disposition', `attachment; filename="brainmantra-course-${req.params.courseId}-progress.xlsx"`); res.send(contents)
  } catch { res.status(500).json({ message: 'Could not create workbook.' }) }
})

router.get('/teacher/reports/course/:courseId.pdf', staff, async (req, res) => {
  try {
    if (!await teacherOwnsCourse(req, req.params.courseId)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const course = await pool.query('SELECT title,level_number FROM lms_courses WHERE id=$1', [req.params.courseId])
    if (!course.rows[0]) return res.status(404).json({ message: 'Course not found.' })
    const report = await pool.query(`SELECT s.name,ca.status assignment_status,COUNT(DISTINCT l.id) FILTER(WHERE l.status='published') published_lessons,COUNT(DISTINCT p.lesson_id) FILTER(WHERE p.completed) completed_lessons,AVG(t.percentage) FILTER(WHERE t.result_released) released_average,COUNT(DISTINCT t.id) FILTER(WHERE t.status='pending_manual_grading') pending_evaluations FROM lms_course_assignments ca JOIN students s ON s.id=ca.student_id LEFT JOIN lms_modules m ON m.course_id=ca.course_id AND m.status='published' LEFT JOIN lms_lessons l ON l.module_id=m.id LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=s.id LEFT JOIN lms_assessments a ON a.course_id=ca.course_id LEFT JOIN lms_assessment_attempts_v2 t ON t.assessment_id=a.id AND t.student_id=s.id WHERE ca.course_id=$1 AND ca.status IN ('assigned','in_progress','completed') GROUP BY s.id,ca.status ORDER BY s.name`, [req.params.courseId])
    const file = simplePdf('BrainMantra LMS — Course Progress', `Level ${course.rows[0].level_number}: ${course.rows[0].title} | Generated ${new Date().toLocaleDateString()}`, report.rows.length ? report.rows : [{ name: 'No assigned students', assignment_status: '—', completed_lessons: 0, published_lessons: 0, released_average: null, pending_evaluations: 0 }])
    res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename="brainmantra-course-${req.params.courseId}-progress.pdf"`); res.send(file)
  } catch { res.status(500).json({ message: 'Could not create PDF report.' }) }
})

router.get('/teacher/gradebook/:courseId/students/:studentId', staff, async (req, res) => {
  try {
    if (!await teacherOwnsCourse(req, req.params.courseId)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const student = await pool.query(`SELECT s.id,s.name,s.username,ca.status assignment_status,ca.assigned_at,ca.due_at,
      COUNT(DISTINCT l.id) FILTER(WHERE l.status='published') AS published_lessons,
      COUNT(DISTINCT p.lesson_id) FILTER(WHERE p.completed) AS completed_lessons
      FROM students s JOIN lms_course_assignments ca ON ca.student_id=s.id
      LEFT JOIN lms_modules m ON m.course_id=ca.course_id AND m.status='published'
      LEFT JOIN lms_lessons l ON l.module_id=m.id LEFT JOIN lms_lesson_progress p ON p.lesson_id=l.id AND p.student_id=s.id
      WHERE s.id=$1 AND ca.course_id=$2 AND ca.status IN ('assigned','in_progress','completed') GROUP BY s.id,ca.id`, [req.params.studentId, req.params.courseId])
    if (!student.rows[0]) return res.status(404).json({ message: 'Student is not assigned to this course.' })
    const attempts = await pool.query(`SELECT t.id,t.status,t.score,t.total_marks,t.percentage,t.result_released,t.submitted_at,t.feedback,a.id AS assessment_id,a.title
      FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id WHERE t.student_id=$1 AND a.course_id=$2 ORDER BY t.submitted_at DESC NULLS LAST`, [req.params.studentId, req.params.courseId])
    res.json({ student: student.rows[0], attempts: attempts.rows })
  } catch { res.status(500).json({ message: 'Could not load student gradebook.' }) }
})

router.get('/teacher/gradebook/:courseId/attempts', staff, async (req, res) => {
  try {
    if (!await teacherOwnsCourse(req, req.params.courseId)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const pageNumber = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
    const pageSize = Math.min(100, Math.max(5, Number.parseInt(req.query.page_size, 10) || 25))
    const search = String(req.query.search || '').trim(); const assessmentId = Number.parseInt(req.query.assessment_id, 10)
    const status = String(req.query.status || ''); const released = String(req.query.released || '')
    const sorts = { student: 's.name', assessment: 'a.title', score: 't.percentage', submitted: 't.submitted_at' }
    const sort = sorts[req.query.sort] || 's.name'; const direction = req.query.direction === 'desc' ? 'DESC' : 'ASC'
    const params = [req.params.courseId]; const where = ['a.course_id=$1'];
    if (search) { params.push(`%${search}%`); where.push(`(s.name ILIKE $${params.length} OR s.username ILIKE $${params.length} OR CAST(s.id AS TEXT)=$${params.length})`) }
    if (Number.isInteger(assessmentId)) { params.push(assessmentId); where.push(`a.id=$${params.length}`) }
    if (['in_progress','submitted','pending_manual_grading','evaluated'].includes(status)) { params.push(status); where.push(`t.status=$${params.length}`) }
    if (released === 'true' || released === 'false') { params.push(released === 'true'); where.push(`t.result_released=$${params.length}`) }
    const filter = where.join(' AND '); const count = await pool.query(`SELECT COUNT(*)::int count FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id JOIN students s ON s.id=t.student_id WHERE ${filter}`, params)
    params.push(pageSize, (pageNumber - 1) * pageSize)
    const rows = await pool.query(`SELECT t.id,t.status,t.submitted_at,t.score,t.total_marks,t.percentage,t.result_released,t.feedback,a.id assessment_id,a.title assessment_title,a.status assessment_status,s.id student_id,s.name student_name,s.username FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id JOIN students s ON s.id=t.student_id WHERE ${filter} ORDER BY ${sort} ${direction} NULLS LAST,t.id ASC LIMIT $${params.length - 1} OFFSET $${params.length}`, params)
    const total = count.rows[0].count; res.json({ records: rows.rows, pagination: { page: pageNumber, page_size: pageSize, total, total_pages: Math.ceil(total / pageSize) } })
  } catch { res.status(500).json({ message: 'Could not load assessment gradebook.' }) }
})

router.get('/teacher/attempts/:id/details', staff, async (req, res) => {
  try {
    const attempt = await pool.query(`SELECT t.*,a.title assessment_title,a.course_id,c.title course_title,s.name student_name,s.username FROM lms_assessment_attempts_v2 t JOIN lms_assessments a ON a.id=t.assessment_id JOIN lms_courses c ON c.id=a.course_id JOIN students s ON s.id=t.student_id WHERE t.id=$1`, [req.params.id])
    if (!attempt.rows[0]) return res.status(404).json({ message: 'Attempt not found.' })
    if (!await teacherOwnsCourse(req, attempt.rows[0].course_id)) return res.status(403).json({ message: 'You are not authorised to manage this course.' })
    const responses = await pool.query(`SELECT r.id,r.answer,r.is_correct,r.awarded_marks,r.feedback,r.needs_manual_grading,r.graded_at,aq.marks,aq.question_snapshot - 'answer_key' AS question FROM lms_assessment_responses r JOIN lms_assessment_questions aq ON aq.id=r.assessment_question_id WHERE r.attempt_id=$1 ORDER BY aq.display_order`, [req.params.id])
    res.json({ attempt: attempt.rows[0], responses: responses.rows })
  } catch { res.status(500).json({ message: 'Could not load attempt details.' }) }
})

router.post('/internal/deadline-reminders', async (req, res) => {
  const supplied = String(req.get('x-lms-scheduler-secret') || '')
  const expected = String(process.env.LMS_SCHEDULER_SECRET || '')
  const suppliedBuffer = Buffer.from(supplied); const expectedBuffer = Buffer.from(expected)
  if (!expected || suppliedBuffer.length !== expectedBuffer.length || !timingSafeEqual(suppliedBuffer, expectedBuffer)) return res.status(401).json({ message: 'Unauthorised scheduler request.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const assessments = await client.query(`SELECT a.id,a.title,a.course_id FROM lms_assessments a WHERE a.status='published' AND a.due_at > NOW() AND a.due_at <= NOW() + INTERVAL '24 hours'`)
    let notified = 0
    for (const assessment of assessments.rows) {
      const recipients = await client.query(`SELECT ca.student_id FROM lms_course_assignments ca WHERE ca.course_id=$1 AND ca.status IN ('assigned','in_progress','completed') AND (NOT EXISTS(SELECT 1 FROM lms_assessment_eligibility e WHERE e.assessment_id=$2) OR EXISTS(SELECT 1 FROM lms_assessment_eligibility e WHERE e.assessment_id=$2 AND e.student_id=ca.student_id))`, [assessment.course_id, assessment.id])
      for (const row of recipients.rows) { await notifyStudent(client, { studentId: row.student_id, eventKey: `deadline-24h:${assessment.id}:${row.student_id}`, title: 'Assessment deadline approaching', message: `${assessment.title} is due within 24 hours.`, link: '/lms/assessments' }); notified++ }
    }
    await client.query('COMMIT'); res.json({ success: true, assessments: assessments.rows.length, recipients_checked: notified })
  } catch { await client.query('ROLLBACK'); res.status(500).json({ message: 'Could not send deadline reminders.' }) } finally { client.release() }
})

export default router
