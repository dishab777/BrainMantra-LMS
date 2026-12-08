/* global process */
/**
 * CLI-only initial teacher bootstrap.
 *
 * Example (PowerShell):
 *   $env:TEACHER_INITIAL_PASSWORD = 'use-a-long-unique-password'
 *   npm run seed:teacher -- --name "Teacher Name" --email teacher@example.com
 *
 * The password is read from an environment variable, never an argument. Existing
 * accounts are never overwritten; use the authenticated admin flow to manage them.
 */
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { fileURLToPath } from 'url'
import pool from './db.js'

function argument(name) {
  const position = process.argv.indexOf(`--${name}`)
  return position >= 0 ? process.argv[position + 1]?.trim() : ''
}

export async function seedInitialTeacher() {
  const name = argument('name')
  const email = argument('email')?.toLowerCase()
  const password = process.env.TEACHER_INITIAL_PASSWORD
  if (!name || !email || !password) {
    throw new Error('Provide --name, --email, and TEACHER_INITIAL_PASSWORD.')
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Provide a valid teacher email address.')
  if (password.length < 12) throw new Error('TEACHER_INITIAL_PASSWORD must be at least 12 characters.')
  if (!pool) throw new Error('DATABASE_URL is required to seed a teacher.')

  const hash = await bcrypt.hash(password, 12)
  const result = await pool.query(
    `INSERT INTO teachers (name, email, password_hash, assigned_levels)
     VALUES ($1, $2, $3, ARRAY[]::TEXT[])
     ON CONFLICT (email) DO NOTHING
     RETURNING id, name, email`,
    [name, email, hash],
  )
  if (!result.rows[0]) throw new Error('A teacher with this email already exists; nothing was changed.')
  console.log(`[seed:teacher] Created teacher account for ${result.rows[0].email}. Assign LMS access through the authenticated admin workflow.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seedInitialTeacher()
    .then(() => pool.end())
    .catch((error) => {
      console.error('[seed:teacher] Failed:', error.message)
      pool?.end()
      process.exitCode = 1
    })
}
