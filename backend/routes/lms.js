/** Stage 2 LMS API. Legacy student level is intentionally never used for course enrolment. */
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import pool from '../db.js'
import { requireStudent, requireTeacher } from '../middleware/auth.js'

const router = Router()
const staff = (req, res, next) => requireTeacher(req, res, next)
const actorId = req => req.teacher?.role === 'admin' ? null : req.teacher?.id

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

router.get('/teacher/courses', staff, async (_req, res) => {
  try {
    const result = await pool.query(`SELECT c.*, COUNT(a.id) FILTER (WHERE a.status IN ('assigned','in_progress')) AS assigned_students
      FROM lms_courses c LEFT JOIN lms_course_assignments a ON a.course_id=c.id GROUP BY c.id ORDER BY c.level_number`)
    res.json(result.rows)
  } catch { res.status(500).json({ message: 'Could not load courses.' }) }
})

router.patch('/teacher/courses/:id', staff, async (req, res) => {
  try {
    const { title, description, instructions, is_active } = req.body
    const result = await pool.query(`UPDATE lms_courses SET title=COALESCE($1,title),description=COALESCE($2,description),instructions=COALESCE($3,instructions),is_active=COALESCE($4,is_active),updated_at=NOW() WHERE id=$5 RETURNING *`, [title, description, instructions, typeof is_active === 'boolean' ? is_active : null, req.params.id])
    if (!result.rows[0]) return res.status(404).json({ message: 'Course not found.' })
    res.json(result.rows[0])
  } catch { res.status(500).json({ message: 'Could not update course.' }) }
})

router.post('/teacher/assignments', staff, async (req, res) => {
  const { course_id, student_ids, due_at = null, instructions = '' } = req.body
  if (!Number.isInteger(course_id) || !Array.isArray(student_ids) || !student_ids.length) return res.status(400).json({ message: 'Select a course and at least one student.' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const course = await client.query('SELECT id,is_active FROM lms_courses WHERE id=$1 FOR UPDATE', [course_id])
    if (!course.rows[0]) throw Object.assign(new Error('Course not found.'), { status: 404 })
    if (!course.rows[0].is_active) throw Object.assign(new Error('Activate the course before assigning it.'), { status: 409 })
    const created = []
    for (const studentId of [...new Set(student_ids.map(Number))]) {
      const insert = await client.query(`INSERT INTO lms_course_assignments (student_id,course_id,assigned_by,due_at,teacher_instructions)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING *`, [studentId, course_id, actorId(req), due_at, instructions])
      if (insert.rows[0]) created.push(insert.rows[0])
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

export default router
