/* Disposable-PostgreSQL LMS verification. Never points this runner at production. */
import 'dotenv/config'
import assert from 'node:assert/strict'
import pool from './db.js'
import { migrateLms } from './lms-migrate.js'
import { seedLmsCourses } from './seed-lms-courses.js'

const url = new URL(process.env.DATABASE_URL || 'postgresql://invalid')
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/test/i.test(url.pathname)) throw new Error('Refusing to run LMS integration tests outside a local test database.')

const fixturePrefix = String(Date.now()).slice(-7)
const mobile = n => `9${fixturePrefix}${String(n).padStart(2, '0')}`
async function main() {
  const legacy = await pool.query(`INSERT INTO students(name,mobile,level) VALUES('Legacy Beginner', $1, 'beginner') RETURNING id,name,mobile,level`, [mobile(1)])
  const original = legacy.rows[0]
  await migrateLms(); await seedLmsCourses(); await migrateLms(); await seedLmsCourses()
  const preserved = await pool.query('SELECT id,name,mobile,level FROM students WHERE id=$1', [original.id])
  assert.deepEqual(preserved.rows[0], original, 'legacy record changed during LMS migration')
  const courseCheck = await pool.query('SELECT COUNT(*)::int count,MIN(level_number)::int min,MAX(level_number)::int max FROM lms_courses')
  assert.deepEqual(courseCheck.rows[0], { count: 11, min: 1, max: 11 })
  const legacyAssignments = await pool.query('SELECT COUNT(*)::int count FROM lms_course_assignments WHERE student_id=$1', [original.id])
  assert.equal(legacyAssignments.rows[0].count, 0, 'legacy student received an automatic assignment')

  const students = []
  for (const [index, level] of ['l1','l1','l2','gm'].entries()) students.push((await pool.query(`INSERT INTO students(name,mobile,level) VALUES($1,$2,$3) RETURNING id`, [`Synthetic Student ${index + 1}`, mobile(index + 2), level])).rows[0].id)
  const level1 = (await pool.query('SELECT id FROM lms_courses WHERE level_number=1')).rows[0].id
  const level2 = (await pool.query('SELECT id FROM lms_courses WHERE level_number=2')).rows[0].id
  await pool.query('UPDATE lms_courses SET is_active=TRUE WHERE id IN ($1,$2)', [level1, level2])
  await pool.query(`INSERT INTO lms_course_assignments(student_id,course_id) VALUES($1,$2),($3,$2),($3,$4),($5,$4)`, [students[0], level1, students[1], level2, students[2]])
  const assignments = await pool.query('SELECT student_id,course_id FROM lms_course_assignments WHERE student_id = ANY($1::int[]) ORDER BY student_id,course_id', [students])
  assert.equal(assignments.rows.length, 4, 'manual assignments were not preserved')
  assert.equal(assignments.rows.some(row => row.student_id === students[3]), false, 'unassigned student was enrolled')

  const duplicate = await pool.query(`SELECT mobile,COUNT(*)::int count FROM students WHERE mobile=$1 GROUP BY mobile`, [original.mobile])
  assert.equal(duplicate.rows[0].count, 1, 'legacy student was duplicated')
  console.log('LMS integration invariants passed:', JSON.stringify({ legacy_student: original.id, synthetic_students: students.length, assignments: assignments.rows.length }))
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => { await pool?.end() })
