import pool from './db.js';

// Ayaan Imam, ID=5, Day 73
async function markAyaan() {
  console.log('\n📋 Processing: Ayaan Imam (ID: 5)');
  
  const { rows: existing } = await pool.query(
    `SELECT * FROM day_records WHERE student_id = 5 AND day_number = 73`
  );

  if (existing.length > 0 && existing[0].completed) {
    console.log('   ⚠️  Already completed. Skipping.');
  } else if (existing.length > 0) {
    await pool.query(
      `UPDATE day_records
       SET completed = TRUE,
           completed_at = COALESCE(completed_at, NOW()),
           opened = TRUE,
           opened_at = COALESCE(opened_at, NOW()),
           updated_at = NOW()
       WHERE student_id = 5 AND day_number = 73`
    );
    console.log('   ✅ Updated day 73 → completed = TRUE');
  } else {
    await pool.query(
      `INSERT INTO day_records (student_id, day_number, opened, opened_at, completed, completed_at, updated_at)
       VALUES (5, 73, TRUE, NOW(), TRUE, NOW(), NOW())`
    );
    console.log('   ✅ Inserted new day 73 record → completed = TRUE');
  }

  console.log('\n🎉 Done!\n');
  await pool.end();
  process.exit(0);
}

markAyaan();
