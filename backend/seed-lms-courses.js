/* global process */
/** Idempotently creates the eleven inactive LMS course shells. */
import 'dotenv/config'
import { fileURLToPath } from 'url'
import pool from './db.js'

const COURSES = Array.from({ length: 11 }, (_, index) => ({
  level: index + 1,
  title: `Level ${index + 1}`,
}))

export async function seedLmsCourses() {
  if (!pool) throw new Error('DATABASE_URL is required to seed LMS courses.')
  for (const course of COURSES) {
    await pool.query(
      `INSERT INTO lms_courses (level_number, title)
       VALUES ($1, $2)
       ON CONFLICT (level_number) DO NOTHING`,
      [course.level, course.title],
    )
  }
  console.log('[lms:seed-courses] Verified 11 inactive course shells. No questions were created.')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seedLmsCourses()
    .then(() => pool.end())
    .catch((error) => {
      console.error('[lms:seed-courses] Seeding failed:', error.message)
      pool?.end()
      process.exitCode = 1
    })
}
