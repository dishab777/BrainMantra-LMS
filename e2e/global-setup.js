/* global process */
import 'dotenv/config'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import bcrypt from 'bcryptjs'
import pg from 'pg'

const { Pool } = pg
const databaseUrl = process.env.DATABASE_URL || ''
const target = new URL(databaseUrl || 'postgresql://invalid')

if (!['localhost', '127.0.0.1'].includes(target.hostname) || !/test/i.test(target.pathname)) {
  throw new Error('Refusing browser-test setup outside a local PostgreSQL database whose name contains "test".')
}

export default async function globalSetup() {
  const pool = new Pool({ connectionString: databaseUrl })
  const run = `${Date.now()}${Math.floor(Math.random() * 10000)}`
  const password = 'E2E-local-password-Only'
  try {
    const course = (await pool.query('SELECT id,title FROM lms_courses WHERE level_number=1')).rows[0]
    assert.ok(course, 'Run the base migration, LMS migration, and LMS course seed before browser tests.')
    await pool.query('UPDATE lms_courses SET is_active=TRUE WHERE id=$1', [course.id])
    const teacher = (await pool.query(`INSERT INTO teachers(name,email,password_hash,assigned_levels)
      VALUES($1,$2,$3,$4) RETURNING id,email`, [`Playwright Teacher ${run}`, `playwright-${run}@test.local`, await bcrypt.hash(password, 12), ['1']])).rows[0]
    const student = (await pool.query(`INSERT INTO students(name,mobile,username,password_hash,level,registration_date)
      VALUES($1,$2,$3,$4,'l1',NOW()) RETURNING id,username`, [`Playwright Student ${run}`, `7${run.slice(-9)}`, `pw-student-${run}`, await bcrypt.hash(password, 12)])).rows[0]
    const unassigned = (await pool.query(`INSERT INTO students(name,mobile,username,password_hash,level,registration_date)
      VALUES($1,$2,$3,$4,'l2',NOW()) RETURNING id,username`, [`Playwright Unassigned ${run}`, `6${run.slice(-9)}`, `pw-unassigned-${run}`, await bcrypt.hash(password, 12)])).rows[0]
    const assignment = (await pool.query('INSERT INTO lms_course_assignments(student_id,course_id,assigned_by,teacher_instructions) VALUES($1,$2,$3,$4) RETURNING id', [student.id, course.id, teacher.id, 'Browser-test instruction'])).rows[0]
    const module = (await pool.query(`INSERT INTO lms_modules(course_id,title,status,display_order,created_by)
      VALUES($1,$2,'published',999,$3) RETURNING id`, [course.id, `Browser module ${run}`, teacher.id])).rows[0]
    await pool.query(`INSERT INTO lms_lessons(module_id,title,description,status,display_order,created_by,published_at)
      VALUES($1,$2,$3,'published',1,$4,NOW())`, [module.id, `Browser lesson ${run}`, 'Synthetic published lesson for browser verification.', teacher.id])
    const question = (await pool.query(`INSERT INTO lms_question_bank(course_id,prompt,question_type,options,answer_key,marks,created_by)
      VALUES($1,$2,'mcq',$3,$4,1,$5) RETURNING id`, [course.id, `Browser question ${run}`, JSON.stringify(['Correct', 'Wrong']), JSON.stringify({ value: 'Correct' }), teacher.id])).rows[0]
    const assessment = (await pool.query(`INSERT INTO lms_assessments(course_id,title,status,max_attempts,created_by)
      VALUES($1,$2,'published',1,$3) RETURNING id,title`, [course.id, `Browser assessment ${run}`, teacher.id])).rows[0]
    await pool.query(`INSERT INTO lms_assessment_questions(assessment_id,question_id,question_snapshot,marks,display_order)
      SELECT $1,id,jsonb_build_object('id',id,'prompt',prompt,'question_type',question_type,'options',options,'answer_key',answer_key),marks,1
      FROM lms_question_bank WHERE id=$2`, [assessment.id, question.id])
    const announcement = (await pool.query(`INSERT INTO lms_announcements(course_id,title,message,status,published_at,created_by)
      VALUES($1,$2,$3,'published',NOW(),$4) RETURNING id`, [course.id, `Browser announcement ${run}`, 'Synthetic announcement for browser verification.', teacher.id])).rows[0]
    await pool.query('INSERT INTO lms_announcement_recipients(announcement_id,student_id) VALUES($1,$2)', [announcement.id, student.id])
    await pool.query(`INSERT INTO lms_calendar_events(course_id,title,starts_at,ends_at,created_by)
      VALUES($1,$2,'2030-01-10T10:00:00Z','2030-01-10T11:00:00Z',$3)`, [course.id, `Browser calendar event ${run}`, teacher.id])
    await writeFile('e2e/.state.json', JSON.stringify({ password, teacher, student, unassigned, assignment, course, assessment }, null, 2))
  } finally {
    await pool.end()
  }
}
