/* global process */
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import pool from './db.js'

const databaseUrl = process.env.DATABASE_URL || ''
const target = new URL(databaseUrl || 'postgresql://invalid')
const password = process.env.LMS_DEMO_PASSWORD || ''

if (!['localhost', '127.0.0.1'].includes(target.hostname) || !/test/i.test(target.pathname)) {
  throw new Error('Refusing to seed demo accounts outside a local PostgreSQL database whose name contains "test".')
}
if (password.length < 12) throw new Error('Set LMS_DEMO_PASSWORD to a local-only password of at least 12 characters.')

const DEMO = {
  admin: { email: 'demo.admin@local.test' },
  teacher: { name: 'Demo LMS Teacher', email: 'demo.teacher@local.test', levels: ['1'] },
  student: { name: 'Demo LMS Student', username: 'demo_student', mobile: '9000000001', level: 'l1' },
}

async function main() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const hash = await bcrypt.hash(password, 12)
    const admin = await client.query(`INSERT INTO admin(email,password_hash) VALUES($1,$2)
      ON CONFLICT(email) DO UPDATE SET password_hash=EXCLUDED.password_hash RETURNING id,email`, [DEMO.admin.email, hash])
    const teacher = await client.query(`INSERT INTO teachers(name,email,password_hash,assigned_levels,is_active) VALUES($1,$2,$3,$4,TRUE)
      ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name,password_hash=EXCLUDED.password_hash,assigned_levels=EXCLUDED.assigned_levels,is_active=TRUE
      RETURNING id,name,email,assigned_levels`, [DEMO.teacher.name, DEMO.teacher.email, hash, DEMO.teacher.levels])
    let student = await client.query('SELECT id,name,username,mobile FROM students WHERE username=$1 OR mobile=$2', [DEMO.student.username, DEMO.student.mobile])
    if (student.rows[0]) {
      student = await client.query(`UPDATE students SET name=$1,mobile=$2,username=$3,password_hash=$4,level=$5
        WHERE id=$6 RETURNING id,name,username,mobile`, [DEMO.student.name, DEMO.student.mobile, DEMO.student.username, hash, DEMO.student.level, student.rows[0].id])
    } else {
      student = await client.query(`INSERT INTO students(name,mobile,username,password_hash,level,registration_date)
        VALUES($1,$2,$3,$4,$5,NOW()) RETURNING id,name,username,mobile`, [DEMO.student.name, DEMO.student.mobile, DEMO.student.username, hash, DEMO.student.level])
    }
    const course = await client.query('SELECT id,title FROM lms_courses WHERE level_number=1')
    if (!course.rows[0]) throw new Error('Level 1 LMS course is missing. Run npm run lms:migrate and npm run lms:seed-courses first.')
    await client.query('UPDATE lms_courses SET is_active=TRUE WHERE id=$1', [course.rows[0].id])
    const assignment = await client.query(`SELECT id FROM lms_course_assignments WHERE student_id=$1 AND course_id=$2 AND status IN ('assigned','in_progress','completed')`, [student.rows[0].id, course.rows[0].id])
    if (!assignment.rows[0]) await client.query(`INSERT INTO lms_course_assignments(student_id,course_id,assigned_by,teacher_instructions)
      VALUES($1,$2,$3,$4)`, [student.rows[0].id, course.rows[0].id, teacher.rows[0].id, 'This is an explicitly assigned local demo course.'])
    await client.query('COMMIT')
    console.log(JSON.stringify({ success: true, admin: admin.rows[0].email, teacher: teacher.rows[0].email, student: student.rows[0].username, course: course.rows[0].title }))
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch(error => { console.error('[seed:lms:demo]', error.message); process.exitCode = 1 })
