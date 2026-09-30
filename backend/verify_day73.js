import pool from './db.js';

async function verify() {
  const { rows } = await pool.query(
    `SELECT s.id, s.name, s.level, dr.day_number, dr.completed, dr.opened, dr.completed_at
     FROM students s
     JOIN day_records dr ON dr.student_id = s.id
     WHERE s.id IN (5, 6) AND dr.day_number = 73`
  );
  console.log('\n✅ Verification - Day 73 Records:\n');
  rows.forEach(r => {
    console.log(`  ${r.name} (ID: ${r.id}, ${r.level}) → Day ${r.day_number} | completed: ${r.completed} | opened: ${r.opened} | at: ${r.completed_at}`);
  });
  console.log('');
  await pool.end();
}
verify();
