import pool from './db.js';

const TARGET_NAMES = ['aafia', 'aayan'];
const TARGET_DAY = 73;

async function markDay73Completed() {
  console.log(`\n🔍 Looking for students: ${TARGET_NAMES.join(', ')}`);
  try {
    // Find the students by name (case-insensitive)
    const { rows: students } = await pool.query(
      `SELECT id, name, level, first_login_date, registration_date
       FROM students
       WHERE LOWER(name) LIKE ANY($1)`,
      [TARGET_NAMES.map(n => `%${n}%`)]
    );

    if (students.length === 0) {
      console.log('❌ No students found matching those names.');
      process.exit(1);
    }

    console.log(`\n✅ Found ${students.length} student(s):`);
    students.forEach(s => console.log(`   → ID: ${s.id} | Name: ${s.name} | Level: ${s.level}`));

    for (const student of students) {
      console.log(`\n📋 Processing: ${student.name} (ID: ${student.id})`);

      // Check current day 73 record
      const { rows: existing } = await pool.query(
        `SELECT * FROM day_records WHERE student_id = $1 AND day_number = $2`,
        [student.id, TARGET_DAY]
      );

      if (existing.length > 0) {
        const rec = existing[0];
        console.log(`   Current record → opened: ${rec.opened}, completed: ${rec.completed}`);

        if (rec.completed) {
          console.log(`   ⚠️  Day ${TARGET_DAY} already marked completed. Skipping.`);
          continue;
        }

        // Update existing record to completed
        await pool.query(
          `UPDATE day_records
           SET completed = TRUE,
               completed_at = COALESCE(completed_at, NOW()),
               opened = TRUE,
               opened_at = COALESCE(opened_at, NOW()),
               updated_at = NOW()
           WHERE student_id = $1 AND day_number = $2`,
          [student.id, TARGET_DAY]
        );
        console.log(`   ✅ Updated day ${TARGET_DAY} → completed = TRUE`);
      } else {
        // No record exists — insert a completed one
        await pool.query(
          `INSERT INTO day_records (student_id, day_number, opened, opened_at, completed, completed_at, updated_at)
           VALUES ($1, $2, TRUE, NOW(), TRUE, NOW(), NOW())`,
          [student.id, TARGET_DAY]
        );
        console.log(`   ✅ Inserted new day ${TARGET_DAY} record → completed = TRUE`);
      }
    }

    console.log('\n🎉 Done! Day 73 marked as completed for all matched students.\n');
  } catch (err) {
    console.error('❌ Error:', err.message);
  } finally {
    await pool.end();
    process.exit(0);
  }
}

markDay73Completed();
