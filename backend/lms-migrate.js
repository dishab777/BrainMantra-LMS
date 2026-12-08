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

CREATE TABLE IF NOT EXISTS lms_question_bank (
  id SERIAL PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE RESTRICT,
  prompt TEXT NOT NULL, question_type TEXT NOT NULL CHECK(question_type IN ('mcq','multiple_select','true_false','fill_blank','short_answer','long_answer','numerical')),
  options JSONB NOT NULL DEFAULT '[]'::jsonb, answer_key JSONB NOT NULL DEFAULT '{}'::jsonb,
  marks NUMERIC(8,2) NOT NULL DEFAULT 1 CHECK(marks>0), difficulty TEXT NOT NULL DEFAULT 'medium' CHECK(difficulty IN ('easy','medium','hard')),
  topic TEXT NOT NULL DEFAULT '', explanation TEXT NOT NULL DEFAULT '', media_url TEXT, created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lms_question_bank_course ON lms_question_bank(course_id,created_at DESC);

CREATE TABLE IF NOT EXISTS lms_assessments (
  id SERIAL PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE RESTRICT, module_id INTEGER REFERENCES lms_modules(id) ON DELETE SET NULL,
  title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', instructions TEXT NOT NULL DEFAULT '', assessment_type TEXT NOT NULL DEFAULT 'graded_quiz',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')), duration_minutes INTEGER, max_attempts SMALLINT NOT NULL DEFAULT 1 CHECK(max_attempts>0),
  passing_percentage NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK(passing_percentage BETWEEN 0 AND 100), starts_at TIMESTAMPTZ, due_at TIMESTAMPTZ,
  shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE, shuffle_options BOOLEAN NOT NULL DEFAULT FALSE, result_release_mode TEXT NOT NULL DEFAULT 'after_manual_release',
  created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lms_assessments_course ON lms_assessments(course_id,status);
CREATE TABLE IF NOT EXISTS lms_assessment_questions (
  id SERIAL PRIMARY KEY, assessment_id INTEGER NOT NULL REFERENCES lms_assessments(id) ON DELETE RESTRICT, question_id INTEGER REFERENCES lms_question_bank(id) ON DELETE SET NULL,
  question_snapshot JSONB NOT NULL, marks NUMERIC(8,2) NOT NULL CHECK(marks>0), display_order INTEGER NOT NULL DEFAULT 0, UNIQUE(assessment_id,display_order)
);
CREATE TABLE IF NOT EXISTS lms_assessment_eligibility (assessment_id INTEGER NOT NULL REFERENCES lms_assessments(id) ON DELETE RESTRICT, student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT, PRIMARY KEY(assessment_id,student_id));
CREATE TABLE IF NOT EXISTS lms_assessment_attempts_v2 (
  id SERIAL PRIMARY KEY, assessment_id INTEGER NOT NULL REFERENCES lms_assessments(id) ON DELETE RESTRICT, student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  attempt_number SMALLINT NOT NULL, status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','submitted','pending_manual_grading','evaluated')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), expires_at TIMESTAMPTZ, submitted_at TIMESTAMPTZ, score NUMERIC(10,2), total_marks NUMERIC(10,2), percentage NUMERIC(5,2), passed BOOLEAN, feedback TEXT, result_released BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE(assessment_id,student_id,attempt_number)
);
CREATE TABLE IF NOT EXISTS lms_assessment_responses (
  id SERIAL PRIMARY KEY, attempt_id INTEGER NOT NULL REFERENCES lms_assessment_attempts_v2(id) ON DELETE RESTRICT, assessment_question_id INTEGER NOT NULL REFERENCES lms_assessment_questions(id) ON DELETE RESTRICT,
  answer JSONB, is_correct BOOLEAN, awarded_marks NUMERIC(8,2), feedback TEXT, needs_manual_grading BOOLEAN NOT NULL DEFAULT FALSE, graded_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL, graded_at TIMESTAMPTZ,
  UNIQUE(attempt_id,assessment_question_id)
);
CREATE INDEX IF NOT EXISTS idx_lms_assessment_attempts_student ON lms_assessment_attempts_v2(student_id,assessment_id);

CREATE TABLE IF NOT EXISTS lms_announcements (
  id SERIAL PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE RESTRICT, title TEXT NOT NULL, message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')), attachment_url TEXT, published_at TIMESTAMPTZ, expires_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS lms_announcement_recipients (announcement_id INTEGER NOT NULL REFERENCES lms_announcements(id) ON DELETE RESTRICT, student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT, read_at TIMESTAMPTZ, PRIMARY KEY(announcement_id,student_id));
CREATE TABLE IF NOT EXISTS lms_notifications (
  id SERIAL PRIMARY KEY, student_id INTEGER REFERENCES students(id) ON DELETE RESTRICT, teacher_id INTEGER REFERENCES teachers(id) ON DELETE RESTRICT,
  event_key TEXT NOT NULL UNIQUE, title TEXT NOT NULL, message TEXT NOT NULL, link TEXT, read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), CHECK(student_id IS NOT NULL OR teacher_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_lms_notifications_student ON lms_notifications(student_id,read_at,created_at DESC);
CREATE TABLE IF NOT EXISTS lms_calendar_events (
  id SERIAL PRIMARY KEY, course_id INTEGER REFERENCES lms_courses(id) ON DELETE RESTRICT, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ, created_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), CHECK(ends_at IS NULL OR ends_at>=starts_at)
);
CREATE INDEX IF NOT EXISTS idx_lms_calendar_course_date ON lms_calendar_events(course_id,starts_at);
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
