/* global process */
/**
 * Non-destructive LMS foundation migration.
 *
 * Run with: npm run lms:migrate
 *
 * This deliberately creates new tables only. It never updates or deletes rows in
 * the existing students, day_records, question_bank, or response tables.
 */
import 'dotenv/config'
import { fileURLToPath } from 'url'
import pool from './db.js'

export const LMS_SQL = `
CREATE TABLE IF NOT EXISTS lms_courses (
  id SERIAL PRIMARY KEY,
  level_number SMALLINT NOT NULL UNIQUE CHECK (level_number BETWEEN 1 AND 11),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  passing_percentage NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK (passing_percentage BETWEEN 0 AND 100),
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes > 0),
  attempt_limit SMALLINT NOT NULL DEFAULT 1 CHECK (attempt_limit > 0),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  result_release_mode TEXT NOT NULL DEFAULT 'after_finalization'
    CHECK (result_release_mode IN ('immediate', 'after_finalization', 'hidden')),
  created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lms_questions (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE RESTRICT,
  prompt TEXT NOT NULL,
  question_type TEXT NOT NULL CHECK (question_type IN ('mcq', 'multiple_select', 'true_false', 'fill_blank', 'short_answer')),
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  accepted_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  marks NUMERIC(8,2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  explanation TEXT,
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lms_questions_course ON lms_questions(course_id, sort_order);

CREATE TABLE IF NOT EXISTS lms_course_assignments (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE RESTRICT,
  assigned_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_at TIMESTAMPTZ,
  teacher_instructions TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'in_progress', 'completed', 'revoked')),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lms_active_assignment
  ON lms_course_assignments(student_id, course_id) WHERE status IN ('assigned', 'in_progress');
CREATE INDEX IF NOT EXISTS idx_lms_assignments_student ON lms_course_assignments(student_id, status);
CREATE INDEX IF NOT EXISTS idx_lms_assignments_course ON lms_course_assignments(course_id, status);

CREATE TABLE IF NOT EXISTS lms_assessment_attempts (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES lms_course_assignments(id) ON DELETE RESTRICT,
  attempt_number SMALLINT NOT NULL CHECK (attempt_number > 0),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'pending_manual_grading', 'finalized', 'expired')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  finalized_at TIMESTAMPTZ,
  score NUMERIC(10,2),
  total_marks NUMERIC(10,2),
  percentage NUMERIC(5,2),
  passed BOOLEAN,
  teacher_feedback TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, attempt_number)
);
CREATE INDEX IF NOT EXISTS idx_lms_attempts_assignment ON lms_assessment_attempts(assignment_id, status);

CREATE TABLE IF NOT EXISTS lms_attempt_answers (
  id SERIAL PRIMARY KEY,
  attempt_id INTEGER NOT NULL REFERENCES lms_assessment_attempts(id) ON DELETE RESTRICT,
  question_id INTEGER NOT NULL REFERENCES lms_questions(id) ON DELETE RESTRICT,
  answer JSONB,
  is_correct BOOLEAN,
  awarded_marks NUMERIC(8,2),
  needs_manual_grading BOOLEAN NOT NULL DEFAULT FALSE,
  graded_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_lms_answers_attempt ON lms_attempt_answers(attempt_id);

ALTER TABLE lms_courses ADD COLUMN IF NOT EXISTS learning_objectives TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS lms_modules (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lms_modules_course ON lms_modules(course_id, display_order);

CREATE TABLE IF NOT EXISTS lms_lessons (
  id SERIAL PRIMARY KEY,
  module_id INTEGER NOT NULL REFERENCES lms_modules(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '', content_format TEXT NOT NULL DEFAULT 'html',
  video_url TEXT, display_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lms_lessons_module ON lms_lessons(module_id, display_order);

CREATE TABLE IF NOT EXISTS lms_lesson_resources (
  id SERIAL PRIMARY KEY,
  lesson_id INTEGER NOT NULL REFERENCES lms_lessons(id) ON DELETE RESTRICT,
  resource_name TEXT NOT NULL, resource_url TEXT NOT NULL, resource_type TEXT NOT NULL,
  created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lms_resources_lesson ON lms_lesson_resources(lesson_id);

CREATE TABLE IF NOT EXISTS lms_lesson_progress (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE RESTRICT,
  module_id INTEGER NOT NULL REFERENCES lms_modules(id) ON DELETE RESTRICT,
  lesson_id INTEGER NOT NULL REFERENCES lms_lessons(id) ON DELETE RESTRICT,
  completed BOOLEAN NOT NULL DEFAULT FALSE, completed_at TIMESTAMPTZ, last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(student_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS idx_lms_progress_student_course ON lms_lesson_progress(student_id, course_id);
`

export async function migrateLms() {
  if (!pool) throw new Error('DATABASE_URL is required to run the LMS migration.')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(LMS_SQL)
    await client.query('COMMIT')
    console.log('[lms:migrate] LMS tables created or verified without modifying legacy data.')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrateLms()
    .then(() => pool.end())
    .catch((error) => {
      console.error('[lms:migrate] Migration failed:', error.message)
      pool?.end()
      process.exitCode = 1
    })
}
